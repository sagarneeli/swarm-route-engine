import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// The map is never drawn in these tests, and jsdom files do not work with Vitest.
URL.createObjectURL = () => "blob:streets";
URL.revokeObjectURL = () => {};
