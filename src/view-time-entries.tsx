import { useState, useEffect } from "react";
import {
  List,
  ActionPanel,
  Action,
  Icon,
  showToast,
  Toast,
  getPreferenceValues,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { getWorklogs, startTimer, stopTimer } from "./api";
import { getTrackingState, setTrackingState, clearTrackingState, addRecentIssue } from "./storage";
import { formatDuration, formatDateTime, getDateRange, getElapsedTime } from "./utils";
import { Worklog, Preferences, DatePeriod, TrackingState } from "./types";

const PERIODS: { id: DatePeriod; title: string }[] = [
  { id: "today", title: "Today" },
  { id: "yesterday", title: "Yesterday" },
  { id: "this-week", title: "This Week" },
  { id: "last-7-days", title: "Last 7 Days" },
  { id: "this-month", title: "This Month" },
];

export default function Command() {
  const [period, setPeriod] = useState<DatePeriod>("today");
  const [worklogs, setWorklogs] = useState<Worklog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [trackingState, setLocalTrackingState] = useState<TrackingState | null>(null);
  const { jiraBaseUrl } = getPreferenceValues<Preferences>();

  useEffect(() => {
    loadData();
  }, [period]);

  async function loadData() {
    setIsLoading(true);
    try {
      const [entries, state] = await Promise.all([fetchWorklogs(), getTrackingState()]);
      setWorklogs(entries);
      setLocalTrackingState(state);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Load Worklogs",
        message: error instanceof Error ? error.message : "An error occurred",
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function fetchWorklogs(): Promise<Worklog[]> {
    const { start, end } = getDateRange(period);
    return getWorklogs(start, end);
  }

  async function handleStartTracking(issueKey: string) {
    try {
      if (trackingState?.isTracking && trackingState.issueKey) {
        await stopTimer(trackingState.issueKey);
      }

      await startTimer(issueKey);
      const newState: TrackingState = {
        isTracking: true,
        issueKey,
        startedAt: new Date().toISOString(),
      };
      await setTrackingState(newState);
      await addRecentIssue(issueKey);
      setLocalTrackingState(newState);

      await showToast({
        style: Toast.Style.Success,
        title: "Timer Started",
        message: `Now tracking ${issueKey}`,
      });

      try {
        await launchCommand({ name: "menu-bar", type: LaunchType.Background });
      } catch {
        // Menu bar refresh is optional
      }
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Start Timer",
        message: error instanceof Error ? error.message : "An error occurred",
      });
    }
  }

  async function handleStopTracking() {
    if (!trackingState?.issueKey) return;

    try {
      await stopTimer(trackingState.issueKey);
      await clearTrackingState();
      setLocalTrackingState({ isTracking: false, issueKey: null, startedAt: null });

      await showToast({
        style: Toast.Style.Success,
        title: "Timer Stopped",
      });

      await loadData();

      try {
        await launchCommand({ name: "menu-bar", type: LaunchType.Background });
      } catch {
        // Menu bar refresh is optional
      }
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Stop Timer",
        message: error instanceof Error ? error.message : "An error occurred",
      });
    }
  }

  const totalSeconds = worklogs.reduce((sum: number, w: Worklog) => sum + w.timeSpentSeconds, 0);
  const currentElapsed =
    trackingState?.isTracking && trackingState.startedAt
      ? getElapsedTime(trackingState.startedAt)
      : 0;

  return (
    <List
      isLoading={isLoading}
      searchBarAccessory={
        <List.Dropdown tooltip="Select Period" value={period} onChange={(val) => setPeriod(val as DatePeriod)}>
          {PERIODS.map((p) => (
            <List.Dropdown.Item key={p.id} title={p.title} value={p.id} />
          ))}
        </List.Dropdown>
      }
    >
      <List.Section title={`Total: ${formatDuration(totalSeconds)}`}>
        {trackingState?.isTracking && trackingState.issueKey && (
          <List.Item
            key="current-tracking"
            icon={{ source: Icon.Clock, tintColor: "green" }}
            title={`Currently Tracking: ${trackingState.issueKey}`}
            subtitle={formatDuration(currentElapsed)}
            accessories={[{ tag: "Active" }]}
            actions={
              <ActionPanel>
                <Action title="Stop Tracking" icon={Icon.Stop} onAction={handleStopTracking} />
                <Action.OpenInBrowser
                  title="Open Issue"
                  url={`${jiraBaseUrl}/browse/${trackingState.issueKey}`}
                />
              </ActionPanel>
            }
          />
        )}
        {worklogs.map((worklog, index) => (
          <List.Item
            key={`${worklog.id}-${index}`}
            icon={Icon.Document}
            title={worklog.issueKey || worklog.issueId}
            subtitle={worklog.issueSummary}
            accessories={[
              { text: formatDuration(worklog.timeSpentSeconds) },
              { text: formatDateTime(worklog.started), icon: Icon.Calendar },
            ]}
            actions={
              <ActionPanel>
                {worklog.issueKey && (
                  <>
                    <Action.OpenInBrowser
                      title="Open Issue in Browser"
                      url={`${jiraBaseUrl}/browse/${worklog.issueKey}`}
                    />
                    <Action
                      title="Start Tracking This Issue"
                      icon={Icon.Play}
                      onAction={() => handleStartTracking(worklog.issueKey!)}
                    />
                  </>
                )}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {worklogs.length === 0 && !isLoading && (
        <List.EmptyView
          icon={Icon.Clock}
          title="No Time Entries"
          description={`No worklogs found for ${PERIODS.find((p) => p.id === period)?.title.toLowerCase()}`}
        />
      )}
    </List>
  );
}
