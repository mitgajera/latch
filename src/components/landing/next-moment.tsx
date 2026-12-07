"use client";

import Link from "next/link";
import { Ico, Roll } from "./icons";
import { pad2, splitLeft } from "./landing-data";
import { momentName, nextMoment, useMinute } from "./use-live";

// The closing call: a live countdown to the next Fed decision, or the next CPI report when no Fed
// date is on the calendar. The clock only exists in the browser, so the figures fill in after hydration.
export function NextMoment() {
  const now = useMinute();
  const next = now === null ? null : nextMoment(now);
  const name = next ? momentName(next) : "Fed decision";
  const left = next && now !== null ? splitLeft(next.at, now) : null;
  const parts = [
    { value: left ? pad2(left.days) : null, unit: "days" },
    { value: left ? pad2(left.hours) : null, unit: "hours" },
    { value: left ? pad2(left.minutes) : null, unit: "minutes" },
  ];

  return (
    <div className="end" id="next">
      <h2 className="reveal mute">The next {name} is in</h2>
      <div className="count reveal" role="timer" aria-label={`Time until the next ${name}`}>
        {parts.map((part) => (
          <div key={part.unit}>
            <b>{part.value === null ? "‒‒" : <Roll text={part.value} />}</b>
            <small>{part.unit}</small>
          </div>
        ))}
      </div>
      <h2 className="reveal last">Be latched for it.</h2>
      <div className="cta reveal">
        <Link className="btn btn-forest press" href="/app">
          Open app
          <Ico name="arrow" />
        </Link>
        <a className="btn btn-ghost press" href="#story">
          How it works
        </a>
      </div>
    </div>
  );
}
