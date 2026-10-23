export const demoWorkspacePath = "/dashboard";

export function startOnboarding() {
  return {
    ok: true,
    path: demoWorkspacePath,
    message:
      "Opens the demo workspace. Login is not implemented yet, so no account is required.",
  };
}
