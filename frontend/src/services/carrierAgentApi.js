import { fetchWithApiFallback, requestJson } from "./apiClient";

const BASE_PATH = "/business/carrier-agent";

export function fetchCarrierAgentHealth() {
  return requestJson(`${BASE_PATH}/health`);
}

export function createCarrierAgentRun(payload) {
  return requestJson(`${BASE_PATH}/runs`, { method: "POST", body: payload });
}

export function fetchCarrierAgentRun(runId) {
  return requestJson(`${BASE_PATH}/runs/${encodeURIComponent(runId)}`);
}

export function fetchCarrierAgentArtifact(runId, artifactId) {
  return fetchWithApiFallback(
    `${BASE_PATH}/runs/${encodeURIComponent(runId)}/artifacts/${encodeURIComponent(artifactId)}`,
    { headers: { Accept: "image/*" } }
  );
}

export function cancelCarrierAgentRun(runId) {
  return requestJson(`${BASE_PATH}/runs/${encodeURIComponent(runId)}`, { method: "DELETE" });
}
