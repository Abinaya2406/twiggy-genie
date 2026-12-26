import { describe, expect, it } from "vitest";
import { canTransitionOrderStatus, getAllowedNextOrderStatuses } from "../src/utils/order-state.js";

describe("Order Lifecycle State Machine", () => {
  it("allows valid forward transitions", () => {
    expect(canTransitionOrderStatus("PLACED", "CONFIRMED")).toBe(true);
    expect(canTransitionOrderStatus("CONFIRMED", "PREPARING")).toBe(true);
    expect(canTransitionOrderStatus("PREPARING", "OUT_FOR_DELIVERY")).toBe(true);
    expect(canTransitionOrderStatus("OUT_FOR_DELIVERY", "DELIVERED")).toBe(true);
  });

  it("blocks invalid backward or skipped transitions", () => {
    expect(canTransitionOrderStatus("DELIVERED", "PREPARING")).toBe(false);
    expect(canTransitionOrderStatus("PLACED", "DELIVERED")).toBe(false);
    expect(canTransitionOrderStatus("CANCELLED", "CONFIRMED")).toBe(false);
    expect(canTransitionOrderStatus("OUT_FOR_DELIVERY", "CANCELLED")).toBe(false);
  });

  it("lists terminal states with no allowed transitions", () => {
    expect(getAllowedNextOrderStatuses("DELIVERED")).toEqual([]);
    expect(getAllowedNextOrderStatuses("CANCELLED")).toEqual([]);
  });
});

