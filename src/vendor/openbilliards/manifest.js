// Identity of the vendored OpenBilliards kernel. Keep in sync with VENDOR.md.

/** Version string reported by `kernel_version()` in pool_wasm. */
export const PINNED_KERNEL_VERSION = '0.1.0+snapshot';

/** First 12 hex characters of the SHA-256 of pool-wasm/pool_wasm_bg.wasm. */
export const KERNEL_BUILD = 'f4559ab99d55';

/** OpenBilliards commit the files were copied from. */
export const COMMIT = 'd91013e479272f65533b508a4c851b549659a3b1';
