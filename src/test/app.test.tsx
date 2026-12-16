import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import App from "../App";

describe("Nova Explorer App Shell", () => {
  it("renders titlebar, sidebar navigation, and dashboard", () => {
    render(<App />);
    expect(screen.getAllByText(/Nova Explorer/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("navigation")).toBeInTheDocument();
    expect(screen.getByText(/Welcome to Nova Explorer/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Search files/i)).toBeInTheDocument();
  });
});
