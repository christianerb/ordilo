// Real answers without usage records. Only stateless calls to the model API.
export function liveUsage() {
  return {
    withUsageScope: (_scope: unknown, run: () => unknown) => run(),
    meteredOpenAIFetch: (url: string | URL, init: RequestInit) => {
      if (!String(url).startsWith("https://api.openai.com/v1/") || JSON.parse(String(init.body)).store !== false)
        throw Error("Unexpected model request");
      return fetch(url, { ...init, redirect: "error" });
    },
  };
}
