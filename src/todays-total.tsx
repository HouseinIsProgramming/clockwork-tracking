import { useState, useEffect } from "react";
import { List, Icon, showToast, Toast, ActionPanel, Action, getPreferenceValues } from "@raycast/api";
import { getWorklogs } from "./api";
import { getTrackingState } from "./storage";
import { formatDuration, formatDate, getElapsedTime } from "./utils";
import { Worklog, TrackingState, Preferences } from "./types";

interface IssueTotal {
  issueKey: string;
  issueSummary?: string;
  totalSeconds: number;
}

export default function Command() {
  const [worklogs, setWorklogs] = useState<Worklog[]>([]);
  const [trackingState, setLocalTrackingState] = useState<TrackingState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { jiraBaseUrl } = getPreferenceValues<Preferences>();

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setIsLoading(true);
    try {
      const today = formatDate(new Date());
      const [entries, state] = await Promise.all([getWorklogs(today, today), getTrackingState()]);
      setWorklogs(entries);
      setLocalTrackingState(state);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Load Data",
        message: error instanceof Error ? error.message : "An error occurred",
      });
    } finally {
      setIsLoading(false);
    }
  }

  const totalSeconds = worklogs.reduce((sum: number, w: Worklog) => sum + w.timeSpentSeconds, 0);
  const currentElapsed =
    trackingState?.isTracking && trackingState.startedAt ? getElapsedTime(trackingState.startedAt) : 0;
  const grandTotal = totalSeconds + currentElapsed;

  const issueMap = new Map<string, IssueTotal>();
  for (const worklog of worklogs) {
    const key = worklog.issueKey || worklog.issueId;
    const existing = issueMap.get(key);
    if (existing) {
      existing.totalSeconds += worklog.timeSpentSeconds;
    } else {
      issueMap.set(key, {
        issueKey: key,
        issueSummary: worklog.issueSummary,
        totalSeconds: worklog.timeSpentSeconds,
      });
    }
  }

  const issueTotals = Array.from(issueMap.values()).sort((a, b) => b.totalSeconds - a.totalSeconds);

  return (
    <List isLoading={isLoading}>
      <List.Section title={`Today's Total: ${formatDuration(grandTotal)}`}>
        {trackingState?.isTracking && trackingState.issueKey && (
          <List.Item
            key="current"
            icon={{ source: Icon.Clock, tintColor: "green" }}
            title={`Currently Tracking: ${trackingState.issueKey}`}
            subtitle={`${formatDuration(currentElapsed)} (not yet logged)`}
            accessories={[{ tag: { value: "Active", color: "green" } }]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Issue"
                  url={`${jiraBaseUrl}/browse/${trackingState.issueKey}`}
                />
              </ActionPanel>
            }
          />
        )}
      </List.Section>

      <List.Section title={`Logged Time: ${formatDuration(totalSeconds)}`}>
        {issueTotals.map((issue) => (
          <List.Item
            key={issue.issueKey}
            icon={Icon.Document}
            title={issue.issueKey}
            subtitle={issue.issueSummary}
            accessories={[{ text: formatDuration(issue.totalSeconds) }]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Issue" url={`${jiraBaseUrl}/browse/${issue.issueKey}`} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {worklogs.length === 0 && !trackingState?.isTracking && !isLoading && (
        <List.EmptyView icon={Icon.Clock} title="No Time Logged Today" description="Start tracking to log time" />
      )}
    </List>
  );
}
