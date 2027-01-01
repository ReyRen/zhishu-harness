/** Exact host reviewed against the pinned community plugin releases. */
export declare const reviewedDshVersion: '0.4.1-alpha.1'

/**
 * Build separate private releases beside the original Paper Reader and Dify Migrator archives.
 * @param tarballsDir - Staging directory containing the pinned archives.
 * @returns Resolves once both releases are written.
 */
export declare function prepareReviewedPlugins(tarballsDir: string): Promise<void>
