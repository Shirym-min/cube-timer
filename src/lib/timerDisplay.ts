export const holdTimes = [0, 100, 200, 300, 400, 500, 550, 750, 1000];

export const timerDisplayOptions = {
  digitSize: ["small", "normal", "large"],
  digitFont: ["normal", "mono", "bold"],
  decimals: ["small", "equal"],
  runningPrecision: ["full", "tenths", "seconds"],
  inspectionClock: ["remaining", "elapsed"],
  scrambleSize: ["small", "normal", "large"],
  scrambleAlign: ["center", "left"],
} as const;

export type TimerDisplay = {
  [K in keyof typeof timerDisplayOptions]: (typeof timerDisplayOptions)[K][number];
};

export const defaultTimerDisplay: TimerDisplay = {
  digitSize: "normal",
  digitFont: "normal",
  decimals: "small",
  runningPrecision: "full",
  inspectionClock: "remaining",
  scrambleSize: "normal",
  scrambleAlign: "center",
};

export function validTimerDisplay(value: Partial<TimerDisplay>) {
  return (Object.keys(timerDisplayOptions) as (keyof TimerDisplay)[]).every(key => {
    const options: readonly string[] = timerDisplayOptions[key];
    const selected = value[key];
    return selected === undefined || options.includes(selected);
  });
}
