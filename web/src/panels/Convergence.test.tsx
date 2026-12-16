import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { Convergence } from "./Convergence";

test("a trip that takes no time still draws a chart", () => {
  const kept = [1, 2].map((iteration) => ({ iteration, bestS: 0, iterationBestS: 0, arrived: 10 }));
  const { container } = render(
    <Convergence laps={2} kept={kept} cleared={null} best={[{ lap: 0, costS: 0 }]} bestName="Best route" />,
  );
  expect(container.querySelector("path.ants")).not.toBeNull();
  expect(container.innerHTML).not.toContain("NaN");
});
