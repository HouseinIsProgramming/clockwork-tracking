import { useState, useEffect } from "react";
import {
  Form,
  ActionPanel,
  Action,
  showToast,
  Toast,
  popToRoot,
  launchCommand,
  LaunchType,
  confirmAlert,
  Alert,
} from "@raycast/api";
import { startTimer, stopTimer } from "./api";
import { getTrackingState, setTrackingState, addRecentIssue, getRecentIssues } from "./storage";
import { extractIssueKey, formatDuration, getElapsedTime } from "./utils";
import { TrackingState } from "./types";

export default function Command() {
  const [issueInput, setIssueInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentState, setCurrentState] = useState<TrackingState | null>(null);
  const [recentIssues, setRecentIssues] = useState<string[]>([]);

  useEffect(() => {
    async function load() {
      const [state, recent] = await Promise.all([getTrackingState(), getRecentIssues()]);
      setCurrentState(state);
      setRecentIssues(recent);
    }
    load();
  }, []);

  async function handleSubmit(values: { issueInput: string }) {
    const issueKey = extractIssueKey(values.issueInput);

    if (!issueKey) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid Issue Key",
        message: "Please enter a valid Jira issue key (e.g., COP-398)",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      if (currentState?.isTracking && currentState.issueKey && currentState.issueKey !== issueKey) {
        const elapsed = currentState.startedAt ? getElapsedTime(currentState.startedAt) : 0;
        const confirmed = await confirmAlert({
          title: "Switch Issue?",
          message: `You're currently tracking ${currentState.issueKey} (${formatDuration(elapsed)}). Stop it and start tracking ${issueKey}?`,
          primaryAction: {
            title: "Switch",
            style: Alert.ActionStyle.Default,
          },
          dismissAction: {
            title: "Cancel",
          },
        });

        if (!confirmed) {
          setIsSubmitting(false);
          return;
        }

        await stopTimer(currentState.issueKey);
      }

      await startTimer(issueKey);

      const newState: TrackingState = {
        isTracking: true,
        issueKey,
        startedAt: new Date().toISOString(),
      };
      await setTrackingState(newState);
      await addRecentIssue(issueKey);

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

      await popToRoot();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Start Timer",
        message: error instanceof Error ? error.message : "An error occurred",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Tracking" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="issueInput"
        title="Issue Key"
        placeholder="COP-398 or paste Jira URL"
        value={issueInput}
        onChange={setIssueInput}
        autoFocus
      />
      {currentState?.isTracking && currentState.issueKey && (
        <Form.Description
          title="Currently Tracking"
          text={`${currentState.issueKey} (${currentState.startedAt ? formatDuration(getElapsedTime(currentState.startedAt)) : ""})`}
        />
      )}
      {recentIssues.length > 0 && (
        <Form.Description title="Recent Issues" text={recentIssues.slice(0, 5).join(", ")} />
      )}
    </Form>
  );
}
