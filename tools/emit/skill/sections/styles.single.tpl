## {{name}} (`{{id}}`, {{count}} icons, single style)

{{name}} has **one style**: outlined strokes on a 24 x 24 grid, {{strokeWidth}} px wide, round caps and joins. There is nothing to choose, so no `--style` option and no style in any identifier.

- Size and colour follow the text: `currentColor`, any size (the grid scales).
- **Web:** `strokeWidth` is a prop (default {{strokeWidth}}); thinner (`1.5`) suits larger sizes, `2` is the designed weight. No secondary colour, no duotone.
- **Native (iOS/macOS/Android):** the stroke width is fixed at {{strokeWidth}}.
- Some icons draw a filled dot or circle inside the outline (for example a pin's centre); it takes the same colour as the outline on every platform.
- To show an active state, change the colour or pick a different icon; there is no bold or filled counterpart of the same icon.
