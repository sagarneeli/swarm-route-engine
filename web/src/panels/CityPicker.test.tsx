import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { CityPicker } from "./CityPicker";

test("offers five cities in a labeled, native menu", async () => {
  const onSelect = vi.fn();
  render(<CityPicker city="boston" loading={null} onSelect={onSelect} />);
  const picker = screen.getByRole("combobox", { name: "City" });
  expect(screen.getAllByRole("option")).toHaveLength(5);
  await userEvent.tab();
  expect(document.activeElement).toBe(picker);
  await userEvent.selectOptions(picker, "London");
  expect(onSelect).toHaveBeenCalledWith("london");
});
