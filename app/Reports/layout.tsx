// "Send now" (Scheduled Reports tab) builds the report and emails it inside a server action: give it up to 60 seconds.
export const maxDuration = 60;

export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
