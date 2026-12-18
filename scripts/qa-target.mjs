export const QA_REPOSITORY = "irons163/ro-survivors-github-page";

export function qaTarget({repository, ref, eventName, baseRef}) {
  return repository === QA_REPOSITORY &&
    (eventName === "pull_request" ? baseRef === "dev" : ref === "refs/heads/dev");
}
