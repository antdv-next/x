import { mount } from "@vue/test-utils";
import { ConfigProvider } from "antdv-next";
import { describe, expect, it } from "vite-plus/test";

import Bubble from "../Bubble";

describe("Bubble zeroRuntime style registration", () => {
  it("keeps registering Bubble styles when host ConfigProvider sets zeroRuntime", () => {
    mount({
      render() {
        return (
          <ConfigProvider theme={{ zeroRuntime: true }}>
            <Bubble content="Styled bubble" />
          </ConfigProvider>
        );
      },
    });

    const css = [...document.querySelectorAll("style")]
      .map(style => style.textContent ?? "")
      .join("\n");
    expect(css).toContain(".antd-bubble-content");
  });
});
