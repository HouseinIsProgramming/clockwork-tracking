import { getPreferenceValues } from "@raycast/api";
import { Preferences, ApiResponse, Worklog } from "./types";

const BASE_URL = "https://api.clockwork.report/v1";

async function apiRequest<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const { apiToken } = getPreferenceValues<Preferences>();

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Token ${apiToken}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 401) {
    throw new Error("Invalid API token. Check your Clockwork API token in Raycast preferences.");
  }

  if (!response.ok) {
    let errorMessage = `API error: ${response.status}`;
    try {
      const errorData = (await response.json()) as { message?: string; error?: string };
      if (errorData.message) {
        errorMessage = errorData.message;
      } else if (errorData.error) {
        errorMessage = errorData.error;
      }
    } catch {
      // Use default error message
    }
    throw new Error(errorMessage);
  }

  return response.json() as Promise<T>;
}

export async function startTimer(issueKey: string): Promise<ApiResponse> {
  return apiRequest<ApiResponse>("/start_timer", {
    method: "POST",
    body: JSON.stringify({ issue_key: issueKey }),
  });
}

export async function stopTimer(issueKey: string): Promise<ApiResponse> {
  return apiRequest<ApiResponse>("/stop_timer", {
    method: "POST",
    body: JSON.stringify({ issue_key: issueKey }),
  });
}

export interface WorklogsApiResponse {
  worklogs?: Worklog[];
  issues?: Record<string, { key: string; summary: string; fields?: { summary?: string } }>;
  [key: string]: unknown;
}

export async function getWorklogs(startDate: string, endDate: string): Promise<Worklog[]> {
  const { accountId } = getPreferenceValues<Preferences>();

  const params = new URLSearchParams({
    starting_at: startDate,
    ending_at: endDate,
    expand: "issues,authors,worklogs",
  });

  if (accountId) {
    params.set("account_id", accountId);
  }

  const response = await apiRequest<WorklogsApiResponse>(`/worklogs?${params.toString()}`);

  // API returns plain array
  let worklogs: Worklog[] = [];
  if (Array.isArray(response)) {
    worklogs = response as unknown as Worklog[];
  } else if (response.worklogs) {
    worklogs = response.worklogs;
  }

  return worklogs.map((w) => {
    const raw = w as unknown as Record<string, unknown>;
    const issue = raw.issue as
      | {
          key?: string;
          fields?: {
            summary?: string;
            status?: { name?: string };
          };
        }
      | undefined;

    return {
      id: String(w.id || Math.random()),
      issueId: String(w.issueId),
      issueKey: issue?.key || w.issueKey || String(w.issueId),
      issueSummary: issue?.fields?.summary || w.issueSummary || "",
      issueStatus: issue?.fields?.status?.name || "",
      timeSpentSeconds: w.timeSpentSeconds || 0,
      started: w.started || "",
    };
  });
}

export async function createWorklog(issueKey: string, startedAt: Date, timeSpentSeconds: number): Promise<void> {
  const { jiraBaseUrl, jiraEmail, jiraApiToken } = getPreferenceValues<Preferences>();

  if (!jiraEmail || !jiraApiToken) {
    throw new Error("Jira email and API token required. Configure in Raycast preferences.");
  }

  const auth = btoa(`${jiraEmail}:${jiraApiToken}`);
  const baseUrl = jiraBaseUrl.replace(/\/+$/, ""); // Remove trailing slashes

  // First verify the issue exists and we have access
  const issueUrl = `${baseUrl}/rest/api/3/issue/${issueKey}`;
  const issueCheck = await fetch(issueUrl, {
    method: "GET",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
  });

  if (issueCheck.status === 401) {
    throw new Error(`Auth failed. Verify email (${jiraEmail}) matches your Jira login.`);
  }

  if (issueCheck.status === 404) {
    throw new Error(`Issue ${issueKey} not found via API (using ${jiraEmail}). You can see it in browser but API can't - check if email matches your Jira login.`);
  }

  if (issueCheck.status === 403) {
    throw new Error(`No access to ${issueKey}. Your Jira account may not have permission.`);
  }

  const url = `${baseUrl}/rest/api/3/issue/${issueKey}/worklog`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      started: startedAt.toISOString().replace("Z", "+0000"),
      timeSpentSeconds,
    }),
  });

  if (response.status === 401) {
    throw new Error("Invalid Jira credentials. Check email and API token in preferences.");
  }

  if (response.status === 403) {
    throw new Error(`No permission to log time on ${issueKey}. Check your Jira access.`);
  }

  if (response.status === 404) {
    // Try to get more details
    const errorData = (await response.json().catch(() => ({}))) as { errorMessages?: string[] };
    const details = errorData.errorMessages?.join(", ") || "";
    throw new Error(`Issue ${issueKey} not found. Check: 1) Issue exists 2) Jira URL is correct (${baseUrl}) 3) You have access. ${details}`);
  }

  if (!response.ok) {
    const errorData = (await response.json().catch(() => ({}))) as { errorMessages?: string[] };
    const msg = errorData.errorMessages?.join(", ") || `Jira API error: ${response.status}`;
    throw new Error(msg);
  }
}
