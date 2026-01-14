import { LocalStorage } from "@raycast/api";
import { TrackingState, DEFAULT_TRACKING_STATE } from "./types";

const TRACKING_STATE_KEY = "tracking-state";
const RECENT_ISSUES_KEY = "recent-issues";
const MAX_RECENT_ISSUES = 10;

export async function getTrackingState(): Promise<TrackingState> {
  const stored = await LocalStorage.getItem<string>(TRACKING_STATE_KEY);
  if (!stored) {
    return DEFAULT_TRACKING_STATE;
  }

  try {
    return JSON.parse(stored) as TrackingState;
  } catch {
    return DEFAULT_TRACKING_STATE;
  }
}

export async function setTrackingState(state: TrackingState): Promise<void> {
  await LocalStorage.setItem(TRACKING_STATE_KEY, JSON.stringify(state));
}

export async function clearTrackingState(): Promise<void> {
  await LocalStorage.setItem(TRACKING_STATE_KEY, JSON.stringify(DEFAULT_TRACKING_STATE));
}

export async function getRecentIssues(): Promise<string[]> {
  const stored = await LocalStorage.getItem<string>(RECENT_ISSUES_KEY);
  if (!stored) {
    return [];
  }

  try {
    return JSON.parse(stored) as string[];
  } catch {
    return [];
  }
}

export async function addRecentIssue(issueKey: string): Promise<void> {
  const recent = await getRecentIssues();
  const filtered = recent.filter((key) => key !== issueKey);
  const updated = [issueKey, ...filtered].slice(0, MAX_RECENT_ISSUES);
  await LocalStorage.setItem(RECENT_ISSUES_KEY, JSON.stringify(updated));
}
