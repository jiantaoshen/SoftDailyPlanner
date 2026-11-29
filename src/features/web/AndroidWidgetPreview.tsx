//AndroidWidgetPreview is a component that displays a preview of the Android home-screen widget.
const rows = [
  { time: '09:45 buffer · 10:00 - 11:00', title: 'Project meeting' },
  { time: '11:00 buffer · 11:15 - 12:15', title: 'Prepare presentation' },
  { time: '13:45 buffer · 14:00 - 14:45', title: 'Review course materials' },
];

export function AndroidWidgetPreview() {
  return (
    <figure className="flex w-full flex-col items-center gap-3">
      <div className="w-full max-w-85 rounded-xl border border-line bg-[#f8fafc] p-3 text-ink shadow-sm">
        <p className="font-bold text-accent">Mon, 23 Nov</p>

        <ul aria-label="Current and upcoming activities" className="divide-y divide-line">
          {rows.map(({ time, title }) => <li key={time} className="py-2">
            <p className="text-sm text-accent">{time}</p>
            <p className="text-xs">{title}</p>
          </li>)}
        </ul>
      </div>

      <figcaption className="w-full max-w-85 text-xs text-muted">Android home-screen widget</figcaption>
  </figure>
  );
}
