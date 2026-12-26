import { describe, expect, it } from "vitest";
import {
  calculateDeliveryEstimate,
  evaluateRestaurantOpenStatus,
  parseTimeToMinutes,
} from "../src/utils/time.js";

describe("Restaurant Time & Delivery Utilities", () => {
  it("parses valid 24-hour times and rejects invalid values", () => {
    expect(parseTimeToMinutes("09:30")).toBe(570);
    expect(parseTimeToMinutes("23:59")).toBe(1439);
    expect(parseTimeToMinutes("24:00")).toBeNull();
    expect(parseTimeToMinutes("9:30")).toBeNull();
  });

  it("returns closed when isOpen flag is false regardless of schedule", () => {
    const now = new Date("2026-01-05T12:00:00Z"); // Monday
    const status = evaluateRestaurantOpenStatus(
      {
        isOpen: false,
        operatingHours: [{ dayOfWeek: 1, openTime: "09:00", closeTime: "22:00" }],
        timeZone: "UTC",
      },
      now
    );
    expect(status.isOpenNow).toBe(false);
    expect(status.reason).toBe("CLOSED_BY_FLAG");
  });

  it("evaluates daytime opening and closing windows accurately", () => {
    const schedule = [{ dayOfWeek: 1, openTime: "10:00", closeTime: "22:00" }];
    expect(
      evaluateRestaurantOpenStatus(
        { isOpen: true, operatingHours: schedule, timeZone: "UTC" },
        new Date("2026-01-05T15:30:00Z")
      ).isOpenNow
    ).toBe(true);

    const beforeOpen = evaluateRestaurantOpenStatus(
      { isOpen: true, operatingHours: schedule, timeZone: "UTC" },
      new Date("2026-01-05T08:00:00Z")
    );
    expect(beforeOpen.isOpenNow).toBe(false);
    expect(beforeOpen.nextOpeningHint).toBe("Opens at 10:00");
  });

  it("handles overnight schedules spanning midnight", () => {
    const schedule = [{ dayOfWeek: 1, openTime: "18:00", closeTime: "02:00" }];
    // Tuesday 01:30 UTC falls within Monday's overnight window
    const status = evaluateRestaurantOpenStatus(
      { isOpen: true, operatingHours: schedule, timeZone: "UTC" },
      new Date("2026-01-06T01:30:00Z")
    );
    expect(status.isOpenNow).toBe(true);
  });

  it("calculates delivery ETA window and timestamps", () => {
    const base = new Date("2026-01-05T12:00:00.000Z");
    const estimate = calculateDeliveryEstimate(25, 35, base);
    expect(estimate.displayText).toBe("25-35 mins");
    expect(estimate.estimatedArrivalMinAt).toBe("2026-01-05T12:25:00.000Z");
    expect(estimate.estimatedArrivalMaxAt).toBe("2026-01-05T12:35:00.000Z");
  });

  it("handles missing delivery time gracefully", () => {
    const estimate = calculateDeliveryEstimate(null, null);
    expect(estimate.displayText).toBe("ETA unavailable");
    expect(estimate.estimatedArrivalMinAt).toBeNull();
  });
});

