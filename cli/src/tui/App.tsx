// The helix TUI: the report and profile views, with `v` switching between them.
import { Box, Text, useApp, useInput } from "ink";
import { useState } from "react";
import { ProfileView, type ProfileViewProps } from "./profile/view.js";
import { ReportView, type ReportViewProps } from "./report/view.js";

export type View = "report" | "profile";

export interface AppProps {
  /** The view to start on. */
  view: View;
  /** Built on first use, since the report analyses the whole pack. */
  report: () => ReportViewProps;
  /** Missing until the mod has written a dump. */
  profile?: ProfileViewProps;
  /** Why there is no profile, shown in its place. */
  noProfile: string;
}

export function App({ view: start, report, profile, noProfile }: AppProps) {
  const { exit } = useApp();
  const [view, setView] = useState(start);
  // Each view keeps its own state outside React, so switching back finds it where it was.
  useInput((input) => {
    if (input === "v") setView(view === "report" ? "profile" : "report");
    else if (input === "q" && view === "profile" && !profile) exit();
  });
  if (view === "report") return <ReportView {...report()} />;
  if (profile) return <ProfileView {...profile} />;
  return (
    <Box flexDirection="column">
      <Text bold>helix profile</Text>
      <Text dimColor>{noProfile}</Text>
      <Text>
        <Text bold>v</Text>
        <Text dimColor> report </Text>
        <Text bold>q</Text>
        <Text dimColor> quit</Text>
      </Text>
    </Box>
  );
}
