import { useState, useRef } from "react";
import { Form, ActionPanel, Action, showToast, Toast, popToRoot } from "@raycast/api";
import { createWorklog } from "./api";

function roundDownToQuarter(date: Date): Date {
  const rounded = new Date(date);
  const minutes = rounded.getMinutes();
  rounded.setMinutes(Math.floor(minutes / 15) * 15);
  rounded.setSeconds(0);
  rounded.setMilliseconds(0);
  return rounded;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatTimeInput(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
}

function parseTime(timeStr: string, baseDate: Date): Date | null {
  const match = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;

  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  const result = new Date(baseDate);
  result.setHours(hours, minutes, 0, 0);
  return result;
}

function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;

  let totalMinutes = 0;

  const hourMatch = s.match(/(\d+(?:\.\d+)?)\s*h/);
  const minMatch = s.match(/(\d+)\s*m/);

  if (hourMatch) {
    totalMinutes += parseFloat(hourMatch[1]) * 60;
  }
  if (minMatch) {
    totalMinutes += parseInt(minMatch[1], 10);
  }

  if (!hourMatch && !minMatch) {
    const num = parseFloat(s);
    if (isNaN(num)) return null;
    totalMinutes = num;
  }

  if (totalMinutes <= 0) return null;

  const roundedUp = Math.ceil(totalMinutes / 15) * 15;
  return roundedUp;
}

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function addMinutesToTime(timeStr: string, minutes: number, baseDate: Date): string | null {
  const date = parseTime(timeStr, baseDate);
  if (!date) return null;
  date.setMinutes(date.getMinutes() + minutes);
  return formatTime(date);
}

function getMinutesBetween(start: string, end: string, baseDate: Date): number | null {
  const startDate = parseTime(start, baseDate);
  const endDate = parseTime(end, baseDate);
  if (!startDate || !endDate) return null;
  const diff = (endDate.getTime() - startDate.getTime()) / 60000;
  if (diff <= 0) return null;
  return Math.ceil(diff / 15) * 15;
}

export default function Command() {
  const now = new Date();
  const defaultTime = roundDownToQuarter(now);

  const [issueKey, setIssueKey] = useState("");
  const [startTime, setStartTime] = useState(formatTime(defaultTime));
  const [endTime, setEndTime] = useState("");
  const [duration, setDuration] = useState("30m");
  const [isLoading, setIsLoading] = useState(false);
  const lastEdited = useRef<"duration" | "endTime">("duration");

  function handleStartTimeChange(v: string) {
    const formatted = formatTimeInput(v);
    setStartTime(formatted);
    if (lastEdited.current === "duration") {
      const mins = parseDuration(duration);
      if (mins) {
        const newEnd = addMinutesToTime(formatted, mins, now);
        if (newEnd) setEndTime(newEnd);
      }
    } else {
      const mins = getMinutesBetween(formatted, endTime, now);
      if (mins) setDuration(formatDuration(mins));
    }
  }

  function handleDurationChange(v: string) {
    setDuration(v);
    lastEdited.current = "duration";
    const mins = parseDuration(v);
    if (mins) {
      const newEnd = addMinutesToTime(startTime, mins, now);
      if (newEnd) setEndTime(newEnd);
    }
  }

  function handleEndTimeChange(v: string) {
    const formatted = formatTimeInput(v);
    setEndTime(formatted);
    lastEdited.current = "endTime";
    const mins = getMinutesBetween(startTime, formatted, now);
    if (mins) setDuration(formatDuration(mins));
  }

  async function handleSubmit() {
    const key = issueKey.toUpperCase().trim();

    if (!key || !/^[A-Z]+-\d+$/.test(key)) {
      await showToast({ style: Toast.Style.Failure, title: "Invalid issue key", message: "Use format: COP-100" });
      return;
    }

    const startDate = parseTime(startTime, now);
    if (!startDate) {
      await showToast({ style: Toast.Style.Failure, title: "Invalid time", message: "Use format: HH:MM" });
      return;
    }

    const durationMinutes = parseDuration(duration);
    if (!durationMinutes) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Invalid duration",
        message: "Use: 30m, 1h, 1h 30m, etc.",
      });
      return;
    }

    const totalSeconds = durationMinutes * 60;

    setIsLoading(true);
    try {
      await createWorklog(key, startDate, totalSeconds);
      await showToast({
        style: Toast.Style.Success,
        title: "Time Logged",
        message: `${formatDuration(durationMinutes)} to ${key}`,
      });
      await popToRoot();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to Log Time",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }

  const parsedDuration = parseDuration(duration);

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Log Time" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="issueKey"
        title="Issue Key"
        placeholder="COP-100"
        value={issueKey}
        onChange={(v) => {
          let formatted = v.toUpperCase();
          if (!/^[A-Z]+-\d/.test(formatted) && /^([A-Z]+)(\d+)$/.test(formatted)) {
            formatted = formatted.replace(/^([A-Z]+)(\d+)$/, "$1-$2");
          }
          setIssueKey(formatted);
        }}
        autoFocus
      />
      <Form.TextField
        id="startTime"
        title="Start Time"
        placeholder="HH:MM"
        value={startTime}
        onChange={handleStartTimeChange}
      />
      <Form.TextField
        id="endTime"
        title="End Time"
        placeholder="HH:MM"
        value={endTime}
        onChange={handleEndTimeChange}
        info="Updates duration automatically"
      />
      <Form.TextField
        id="duration"
        title="Duration"
        placeholder="30m"
        value={duration}
        onChange={handleDurationChange}
        info={parsedDuration ? `Logs: ${formatDuration(parsedDuration)}` : "e.g. 30m, 1h, 1h 30m"}
      />
    </Form>
  );
}
