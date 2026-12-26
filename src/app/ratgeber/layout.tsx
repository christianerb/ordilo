import "./magazine.css";

export default function GuideLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="journal">{children}</div>;
}
