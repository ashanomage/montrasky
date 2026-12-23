// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title SextantRouter
/// @notice Routes into and out of Montra composites in one transaction: atomic arbitrage between a composite's
///         pool and its basket, minting with tokens the caller already holds, and swapping one composite for
///         another without selling the tokens both hold.
/// @dev No owner, no admin, no fee, no upgrade. It keeps nothing between calls: every function ends by sending
///      the caller all HYPE and tokens it touched, and reverts unless the caller gets at least the minimum named.
///      Routes are paths of Uniswap v4 pools from native HYPE to an asset, the same shape CompositeZapV3 takes.
///      An empty route means "move this asset in kind" (sent to the caller as a token, never swapped).

struct PoolKey {
    address currency0;
    address currency1;
    uint24 fee;
    int24 tickSpacing;
    address hooks;
}

struct SwapParams {
    bool zeroForOne;
    int256 amountSpecified;
    uint160 sqrtPriceLimitX96;
}

interface IPoolManager {
    function unlock(bytes calldata data) external returns (bytes memory);
    function swap(PoolKey memory key, SwapParams memory params, bytes calldata hookData) external returns (int256);
    function sync(address currency) external;
    function settle() external payable returns (uint256);
    function take(address currency, address to, uint256 amount) external;
}

interface IV3Pool {
    function swap(address recipient, bool zeroForOne, int256 amountSpecified, uint160 sqrtPriceLimitX96, bytes calldata data)
        external
        returns (int256 amount0, int256 amount1);
}

interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function allowance(address, address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}

interface IWETH {
    function deposit() external payable;
    function withdraw(uint256) external;
}

interface IComposite {
    function assets() external view returns (address[] memory);
    function claimMask() external view returns (uint256);
    function harvest(uint256 mask) external;
    function previewMint(uint256 shares) external view returns (uint256[] memory);
    function mint(uint256 shares, address to, uint256[] calldata maxIn) external returns (uint256[] memory);
    function redeem(uint256 shares, address to, uint256 skipMask, uint256[] calldata minOut) external returns (uint256[] memory);
}

struct ZapBuy {
    address composite;
    uint256 shares;
    PoolKey[][] routes;
    uint256[] maxSpend;
    address to;
    uint256 deadline;
}

interface ICompositeZap {
    function zapIn(ZapBuy calldata b) external payable returns (uint256[] memory spent);
}

contract SextantRouter {
    IPoolManager public immutable poolManager;
    ICompositeZap public immutable zap;
    address public immutable wrapped;

    uint160 internal constant MIN_SQRT_PRICE_PLUS_ONE = 4295128740;
    uint160 internal constant MAX_SQRT_PRICE_MINUS_ONE = 1461446703485210103287273052203988822378723970341;

    uint256 private locked = 1;

    error Expired();
    error Reentered();
    error BadLength();
    error NoRoute(address asset);
    error BadRoute(address asset);
    error BelowMin(uint256 out, uint256 min);
    error NotPoolManager();
    error NativeRefused();
    error TransferFailed(address token);

    event Arbitrage(address indexed caller, address indexed composite, uint8 direction, uint256 hypeIn, uint256 hypeOut);
    event MintedWithBags(address indexed caller, address indexed composite, uint256 shares, uint256 hypeSpent);
    event BasketSwapped(address indexed caller, address indexed from, address indexed to, uint256 sharesIn, uint256 sharesOut);

    constructor(IPoolManager _poolManager, ICompositeZap _zap, address _wrapped) {
        poolManager = _poolManager;
        zap = _zap;
        wrapped = _wrapped;
    }

    modifier guarded(uint256 deadline) {
        if (block.timestamp > deadline) revert Expired();
        if (locked != 1) revert Reentered();
        locked = 2;
        _;
        locked = 1;
    }

    /// Native HYPE arrives from the pool manager (takes), the wrapped token (withdraw) and the zap (its refund).
    receive() external payable {
        if (msg.sender != address(poolManager) && msg.sender != wrapped && msg.sender != address(zap)) revert NativeRefused();
    }

    // ------------------------------------------------------------------ plain routes

    /// Buy shares in the composite's HYPE pool with all the HYPE sent. Reverts under minShares.
    function poolBuy(address composite, PoolKey calldata pool, uint256 minShares, uint256 deadline)
        external
        payable
        guarded(deadline)
        returns (uint256 shares)
    {
        _checkSharePool(composite, pool);
        shares = _swapPath(_one(pool), address(0), composite, msg.value);
        if (shares < minShares) revert BelowMin(shares, minShares);
        _transfer(composite, msg.sender, shares);
    }

    /// Sell `shares` (pulled with the caller's approval) in the composite's HYPE pool. Reverts under minOut.
    function poolSell(address composite, PoolKey calldata pool, uint256 shares, uint256 minOut, uint256 deadline)
        external
        guarded(deadline)
        returns (uint256 out)
    {
        _checkSharePool(composite, pool);
        _pull(composite, msg.sender, shares);
        out = _swapPath(_one(pool), composite, address(0), shares);
        if (out < minOut) revert BelowMin(out, minOut);
        _sendNative(msg.sender, out);
    }

    /// Leave a composite: collect its rewards first (a redeem alone never does), redeem `shares`, sell every routed
    /// asset not in keepMask to HYPE, and send the caller the HYPE plus the kept and unrouted assets in kind.
    /// Reverts unless the HYPE is at least minOut.
    function redeemSell(address composite, uint256 shares, PoolKey[][] calldata routes, uint256 keepMask, uint256 minOut, uint256 deadline)
        external
        guarded(deadline)
        returns (uint256 out)
    {
        address[] memory assets = IComposite(composite).assets();
        if (routes.length != assets.length) revert BadLength();
        _pull(composite, msg.sender, shares);
        _harvest(composite);
        IComposite(composite).redeem(shares, address(this), 0, new uint256[](assets.length));
        uint256[] memory keep = new uint256[](assets.length);
        for (uint256 i; i < assets.length; ++i) {
            if (keepMask & (1 << i) != 0) keep[i] = type(uint256).max;
        }
        _sellAll(assets, routes, keep);
        out = address(this).balance;
        if (out < minOut) revert BelowMin(out, minOut);
        _sweep(assets, msg.sender);
        if (out > 0) _sendNative(msg.sender, out);
    }

    // ------------------------------------------------------------------ arbitrage

    /// Pool under value: buy shares in the pool with all the HYPE sent, redeem them, sell every routed asset back to
    /// HYPE. Unrouted assets go to the caller in kind. Reverts unless the HYPE returned is at least minOut.
    function arbPoolToRedeem(address composite, PoolKey calldata pool, PoolKey[][] calldata routes, uint256 minOut, uint256 deadline)
        external
        payable
        guarded(deadline)
        returns (uint256 out)
    {
        _checkSharePool(composite, pool);
        _swapPath(_one(pool), address(0), composite, msg.value);
        uint256 shares = IERC20(composite).balanceOf(address(this));
        address[] memory assets = IComposite(composite).assets();
        if (routes.length != assets.length) revert BadLength();
        IComposite(composite).redeem(shares, address(this), 0, new uint256[](assets.length));
        _sellAll(assets, routes, new uint256[](assets.length));
        out = address(this).balance;
        if (out < minOut) revert BelowMin(out, minOut);
        _sendNative(msg.sender, out);
        emit Arbitrage(msg.sender, composite, 0, msg.value, out);
    }

    /// Pool over value: buy `shares` through the zap with the HYPE sent, sell them in the pool.
    /// Reverts unless the HYPE returned is at least minOut.
    function arbMintToPool(
        address composite,
        uint256 shares,
        PoolKey[][] calldata routes,
        uint256[] calldata maxSpend,
        PoolKey calldata pool,
        uint256 minOut,
        uint256 deadline
    ) external payable guarded(deadline) returns (uint256 out) {
        _checkSharePool(composite, pool);
        zap.zapIn{value: msg.value}(ZapBuy(composite, shares, routes, maxSpend, address(this), deadline));
        uint256 got = IERC20(composite).balanceOf(address(this));
        _swapPath(_one(pool), composite, address(0), got);
        out = address(this).balance;
        if (out < minOut) revert BelowMin(out, minOut);
        _sendNative(msg.sender, out);
        emit Arbitrage(msg.sender, composite, 1, msg.value, out);
    }

    // ------------------------------------------------------------------ minting with what the caller holds

    /// Mint `shares` to the caller using the tokens it already holds (up to `use[i]` of asset i, pulled with its
    /// approval) and buying only what is missing: up to `spend[i]` HYPE goes into asset i, exact input, quoted
    /// off chain with headroom. Whatever is bought beyond the need, and unspent HYPE, goes back to the caller.
    function mintWithBags(
        address composite,
        uint256 shares,
        uint256[] calldata use,
        uint256[] calldata spend,
        PoolKey[][] calldata routes,
        uint256 deadline
    ) external payable guarded(deadline) {
        address[] memory assets = IComposite(composite).assets();
        if (use.length != assets.length || spend.length != assets.length || routes.length != assets.length) revert BadLength();
        for (uint256 i; i < assets.length; ++i) {
            if (use[i] > 0) _pull(assets[i], msg.sender, use[i]);
        }
        uint256 hypeBefore = address(this).balance;
        _fillAndMint(composite, shares, assets, spend, routes, msg.sender);
        uint256 left = address(this).balance;
        emit MintedWithBags(msg.sender, composite, shares, hypeBefore - left);
        _sweep(assets, msg.sender);
        if (left > 0) _sendNative(msg.sender, left);
    }

    /// Swap `sharesIn` of composite `from` for `sharesOut` of composite `to`: redeem `from`, keep what `to` needs,
    /// sell the rest (along `sellRoutes`, by `from`'s asset order), buy what is missing (along `buyRoutes`, by `to`'s
    /// asset order) with the proceeds plus any HYPE sent, mint, and return every leftover HYPE and token.
    /// Reverts unless the HYPE returned is at least minHypeBack.
    struct Basket {
        address from;
        uint256 sharesIn;
        PoolKey[][] sellRoutes; // by `from`'s asset order
        address to;
        uint256 sharesOut;
        PoolKey[][] buyRoutes; // by `to`'s asset order
        uint256[] spend; // HYPE allowed into each of `to`'s assets that is missing
        uint256 minHypeBack;
    }

    function swapBasket(Basket calldata s, uint256 deadline) external payable guarded(deadline) {
        address[] memory a = IComposite(s.from).assets();
        address[] memory b = IComposite(s.to).assets();
        if (s.sellRoutes.length != a.length || s.buyRoutes.length != b.length || s.spend.length != b.length) revert BadLength();
        _pull(s.from, msg.sender, s.sharesIn);
        IComposite(s.from).redeem(s.sharesIn, address(this), 0, new uint256[](a.length));
        _sellAll(a, s.sellRoutes, _keepFor(a, b, s.to, s.sharesOut));
        _fillAndMint(s.to, s.sharesOut, b, s.spend, s.buyRoutes, msg.sender);
        uint256 left = address(this).balance;
        if (left < s.minHypeBack) revert BelowMin(left, s.minHypeBack);
        _sweep(a, msg.sender);
        _sweep(b, msg.sender);
        if (left > 0) _sendNative(msg.sender, left);
        emit BasketSwapped(msg.sender, s.from, s.to, s.sharesIn, s.sharesOut);
    }

    /// For each of `a`, how much `to` needs of it for `shares` (zero if `to` does not hold it).
    function _keepFor(address[] memory a, address[] memory b, address to, uint256 shares) internal returns (uint256[] memory keep) {
        _harvest(to);
        uint256[] memory need = IComposite(to).previewMint(shares);
        keep = new uint256[](a.length);
        for (uint256 i; i < a.length; ++i) {
            for (uint256 j; j < b.length; ++j) {
                if (a[i] == b[j]) keep[i] = need[j];
            }
        }
    }

    // ------------------------------------------------------------------ internals

    /// Holds what this contract has of each asset against what `shares` need, buys the gap with HYPE, mints to `to`.
    function _fillAndMint(
        address composite,
        uint256 shares,
        address[] memory assets,
        uint256[] calldata spend,
        PoolKey[][] calldata routes,
        address to
    ) internal {
        _harvest(composite);
        uint256[] memory need = IComposite(composite).previewMint(shares);
        for (uint256 i; i < assets.length; ++i) {
            uint256 have = IERC20(assets[i]).balanceOf(address(this));
            if (have < need[i]) {
                uint256 gap = need[i] - have;
                if (assets[i] == wrapped) {
                    IWETH(wrapped).deposit{value: gap}();
                } else {
                    if (routes[i].length == 0 || spend[i] == 0) revert NoRoute(assets[i]);
                    _swapPath(routes[i], address(0), assets[i], spend[i]);
                    uint256 got = IERC20(assets[i]).balanceOf(address(this));
                    if (got < need[i]) revert BelowMin(got, need[i]);
                }
            }
            _approve(assets[i], composite, need[i]);
        }
        IComposite(composite).mint(shares, to, need);
        for (uint256 i; i < assets.length; ++i) _approve(assets[i], composite, 0);
    }

    function _harvest(address composite) internal {
        uint256 mask = IComposite(composite).claimMask();
        if (mask != 0) IComposite(composite).harvest(mask);
    }

    /// Sells this contract's balance of each asset above keep[i] to HYPE. WHYPE is unwrapped; unrouted assets stay.
    function _sellAll(address[] memory assets, PoolKey[][] calldata routes, uint256[] memory keep) internal {
        for (uint256 i; i < assets.length; ++i) {
            uint256 bal = IERC20(assets[i]).balanceOf(address(this));
            if (bal <= keep[i]) continue;
            uint256 amt = bal - keep[i];
            if (assets[i] == wrapped) {
                IWETH(wrapped).withdraw(amt);
            } else if (routes[i].length > 0) {
                _swapPath(_reverse(routes[i]), assets[i], address(0), amt);
            }
        }
    }

    function _sweep(address[] memory assets, address to) internal {
        for (uint256 i; i < assets.length; ++i) {
            uint256 bal = IERC20(assets[i]).balanceOf(address(this));
            if (bal > 0) _transfer(assets[i], to, bal);
        }
    }

    function _checkSharePool(address composite, PoolKey calldata pool) internal pure {
        if (pool.currency0 != address(0) || pool.currency1 != composite) revert BadRoute(composite);
    }

    function _one(PoolKey calldata k) internal pure returns (PoolKey[] memory p) {
        p = new PoolKey[](1);
        p[0] = k;
    }

    function _reverse(PoolKey[] calldata r) internal pure returns (PoolKey[] memory p) {
        p = new PoolKey[](r.length);
        for (uint256 i; i < r.length; ++i) p[i] = r[r.length - 1 - i];
    }

    // ------------------------------------------------------------------ swap engine (exact input only)
    // A path is walked one step at a time. Steps, as the zap writes them:
    //  - the wrap: key (0, WHYPE, fee 0, tick spacing 0): deposit or withdraw native HYPE;
    //  - an outside pool: fee 0, tick spacing 0, hooks = a pool of the Uniswap v3 shape on another exchange;
    //  - any other key: a Uniswap v4 pool on Montra's pool manager, swapped inside unlock.

    address private expectedPool; // the one outside pool allowed to call back, set only while it swaps

    function _isWrap(PoolKey memory k) internal view returns (bool) {
        return k.currency0 == address(0) && k.currency1 == wrapped && k.fee == 0 && k.tickSpacing == 0;
    }

    function _isOutside(PoolKey memory k) internal pure returns (bool) {
        return k.fee == 0 && k.tickSpacing == 0 && k.hooks != address(0) && k.currency0 != address(0);
    }

    function _swapPath(PoolKey[] memory path, address tokenIn, address tokenOut, uint256 amountIn) internal returns (uint256) {
        if (amountIn == 0) return 0;
        address cur = tokenIn;
        uint256 amt = amountIn;
        for (uint256 h; h < path.length; ++h) {
            PoolKey memory k = path[h];
            if (_isWrap(k)) {
                if (cur == address(0)) { IWETH(wrapped).deposit{value: amt}(); cur = wrapped; }
                else if (cur == wrapped) { IWETH(wrapped).withdraw(amt); cur = address(0); }
                else revert BadRoute(cur);
                continue;
            }
            bool zeroForOne = cur == k.currency0;
            if (!zeroForOne && cur != k.currency1) revert BadRoute(cur);
            address next = zeroForOne ? k.currency1 : k.currency0;
            amt = _isOutside(k) ? _outsideSwap(k.hooks, cur, zeroForOne, amt) : _v4Swap(k, cur, next, zeroForOne, amt);
            if (amt == 0) revert BadRoute(cur);
            cur = next;
        }
        if (cur != tokenOut) revert BadRoute(tokenOut);
        return amt;
    }

    function _v4Swap(PoolKey memory k, address tokenIn, address tokenOut, bool zeroForOne, uint256 amountIn) internal returns (uint256) {
        bytes memory r = poolManager.unlock(abi.encode(k, tokenIn, tokenOut, zeroForOne, amountIn));
        return abi.decode(r, (uint256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        (PoolKey memory k, address tokenIn, address tokenOut, bool zeroForOne, uint256 amountIn) =
            abi.decode(data, (PoolKey, address, address, bool, uint256));
        int256 d = poolManager.swap(
            k, SwapParams(zeroForOne, -int256(amountIn), zeroForOne ? MIN_SQRT_PRICE_PLUS_ONE : MAX_SQRT_PRICE_MINUS_ONE), ""
        );
        int128 inD = zeroForOne ? int128(d >> 128) : int128(d);
        int128 outD = zeroForOne ? int128(d) : int128(d >> 128);
        if (outD <= 0 || inD > 0) revert BadRoute(tokenIn);
        _settle(tokenIn, uint256(uint128(-inD)));
        uint256 out = uint256(uint128(outD));
        poolManager.take(tokenOut, address(this), out);
        return abi.encode(out);
    }

    function _outsideSwap(address pool, address tokenIn, bool zeroForOne, uint256 amountIn) internal returns (uint256) {
        expectedPool = pool;
        (int256 a0, int256 a1) = IV3Pool(pool).swap(
            address(this), zeroForOne, int256(amountIn), zeroForOne ? MIN_SQRT_PRICE_PLUS_ONE : MAX_SQRT_PRICE_MINUS_ONE, abi.encode(tokenIn)
        );
        expectedPool = address(0);
        int256 out = zeroForOne ? -a1 : -a0;
        if (out <= 0) revert BadRoute(pool);
        return uint256(out);
    }

    /// The outside pool asks to be paid during its swap. Only the pool this contract is swapping in may ask, once.
    function uniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external {
        if (expectedPool == address(1)) revert Quote(uint256(-(amount0Delta > 0 ? amount1Delta : amount0Delta)));
        if (msg.sender != expectedPool || msg.sender == address(0)) revert NotPoolManager();
        expectedPool = address(0);
        address tokenIn = abi.decode(data, (address));
        uint256 owed = uint256(amount0Delta > 0 ? amount0Delta : amount1Delta);
        _transfer(tokenIn, msg.sender, owed);
    }

    /// Quote one outside step without moving anything: the pool's callback is answered with a revert carrying the
    /// amount out. Called by eth_call only; it always reverts with Quote(amountOut).
    error Quote(uint256 amountOut);

    function quoteOutside(address pool, bool zeroForOne, uint256 amountIn) external {
        expectedPool = address(1); // marks quote mode; no real pool has this address
        (bool ok, bytes memory r) = pool.call(
            abi.encodeWithSelector(
                IV3Pool.swap.selector, address(this), zeroForOne, int256(amountIn), zeroForOne ? MIN_SQRT_PRICE_PLUS_ONE : MAX_SQRT_PRICE_MINUS_ONE, ""
            )
        );
        ok;
        expectedPool = address(0);
        assembly { revert(add(r, 32), mload(r)) }
    }

    function _settle(address currency, uint256 amount) internal {
        if (currency == address(0)) {
            poolManager.settle{value: amount}();
        } else {
            poolManager.sync(currency);
            _transfer(currency, address(poolManager), amount);
            poolManager.settle();
        }
    }

    // ------------------------------------------------------------------ token plumbing (tolerates tokens that return nothing)

    function _transfer(address token, address to, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        if (!ok || (r.length > 0 && !abi.decode(r, (bool)))) revert TransferFailed(token);
    }

    function _pull(address token, address from, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, address(this), amount));
        if (!ok || (r.length > 0 && !abi.decode(r, (bool)))) revert TransferFailed(token);
    }

    function _approve(address token, address spender, uint256 amount) internal {
        (bool ok, bytes memory r) = token.call(abi.encodeWithSelector(IERC20.approve.selector, spender, amount));
        if (!ok || (r.length > 0 && !abi.decode(r, (bool)))) revert TransferFailed(token);
    }

    function _sendNative(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed(address(0));
    }
}
