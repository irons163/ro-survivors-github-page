// A host with its own download queue starts the timer on dispatch. Starting
// another timer on the page would charge unrelated requests to this file.
export function assetDeadline(ms) {
  return import.meta.queuedAssetDownloads ? undefined : AbortSignal.timeout(ms);
}
