import React from 'react';

const tasks = [
  { label: '10 min training', column: 'col-start-2', width: 'w-1/3' },
  { label: '20 min reading', column: 'col-start-4', width: 'w-2/3' },
];

export function AdaptivePlanningDiagram() {
  return (
    <figure className="rounded-[20px] border border-line bg-white px-5 py-6 sm:px-8 sm:py-8">
      <div
        role="img"
        aria-label="Today's schedule from 6:00 to 18:00 includes shopping and lunch. Blue shows free time and orange shows task time. Ten minutes of training and twenty minutes of reading move up from the to-do list into two gaps."
        className="mx-auto w-full max-w-170"
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-lg font-bold text-accent">Today's schedule from 6:00 to 18:00</p>

          <div className="ml-auto flex flex-wrap justify-end gap-x-3 gap-y-1 text-md font-medium text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-accent-fill" />
              Free time
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-widget-active" />
              Task time
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-4 text-center text-sm font-semibold text-widget-active-ink">
          <span className="col-start-1 row-start-1">Shopping</span>
          <span className="col-start-3 row-start-1">Lunch</span>
        </div>
        <div className="mt-1 grid h-3.5 grid-cols-4 justify-items-center overflow-hidden rounded-full bg-accent-fill">
          <span className="col-start-1 row-start-1 h-full w-1/2 border-x border-white bg-widget-active" />
          <span className="col-start-3 row-start-1 h-full w-1/2 border-x border-white bg-widget-active" />
          {tasks.map(({ label, column, width }) => (
            <span key={label} className={`${column} ${width} row-start-1 h-full border-x border-white bg-widget-active`} />
          ))}
        </div>

        <div className="mt-1 grid grid-cols-4">
          <p className="col-start-1 row-start-1 self-end pb-1 text-[14px] leading-5 font-bold text-widget-active-ink">To-do Tasks</p>
          {tasks.map(({ label, column }) => (
            <div key={label} className={`${column} row-start-1 flex min-w-0 flex-col items-center`}>
              <span className="relative mb-1 h-9 w-4 text-widget-active-ink">
                <span className="absolute top-1 bottom-0 left-1/2 -translate-x-1/2 border-l-2 border-dashed border-current" />
                <span className="absolute top-0.75 left-1/2 size-2 -translate-x-1/2 rotate-45 border-t-2 border-l-2 border-current" />
              </span>
              <span className="rounded-lg bg-widget-active px-1.5 py-1.5 text-center text-[12px] leading-4 font-semibold text-widget-active-ink sm:px-3 sm:text-[13px]">
                {label}
              </span>
            </div>
          ))}
        </div>
      </div>
      <figcaption className="mx-auto mt-4 max-w-[680px] border-t border-line pt-3 text-[14px] leading-5 text-muted">
        Add your tasks and how long they take. SoftDailyPlanner fits them into today's schedule when there's room, helping you avoid a last-minute rush.
      </figcaption>
    </figure>
  );
}

