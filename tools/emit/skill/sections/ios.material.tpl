## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

Swift Package, iOS {{iosMin}}+ / macOS {{macosMin}}+, one product per style, all re-exporting `{{Collection}}Core`. Linking a style adds its own Asset Catalog (vector SVG, template rendering).

### Products

{{iosProducts}}

Dependency (once per project; `icons get` prints the same lines for any icon and style):

{{iosDependency}}

In Xcode: File > Add Package Dependencies (Add Local for a checkout), then tick the style products you use for the app target.

### Usage

```swift
import {{swiftProduct}}{{exAPascal}}          // also provides {{IconEnum}} and the other APIs

// SwiftUI
Image({{label}}: .home, .{{exACamel}})                  // icon-only control: automatic label "home"
    .foregroundStyle(.pink)
Label("Home", {{label}}: .home, .{{exACamel}})     // icon next to a visible title: the icon is decorative

// UIKit
imageView.image = UIImage.{{label}}(.home, .{{exACamel}})
imageView.tintColor = .systemPink
imageView.accessibilityLabel = {{IconEnum}}.home.accessibilityLabel   // icon-only control; UIImage itself carries no label

// AppKit
imageView.image = NSImage.{{label}}(.home, .{{exACamel}})
imageView.contentTintColor = .systemPink
imageView.setAccessibilityLabel({{IconEnum}}.home.accessibilityLabel)
```

Public API, in `{{Collection}}Core`:

```swift
public enum {{IconEnum}}: String, CaseIterable, Sendable   // rawValue is the kebab name
public struct {{IconStyleType}}: Sendable, Hashable        // name + bundle
extension Image {
    init({{label}}: {{IconEnum}}, _ style: {{IconStyleType}})                  // automatic label: the name with hyphens as spaces ("{{exNameSpaced}}")
    init({{label}}: {{IconEnum}}, _ style: {{IconStyleType}}, label: Text)      // your own, ideally localized, label
    init({{decorativeLabel}}: {{IconEnum}}, _ style: {{IconStyleType}})    // hidden from VoiceOver
}
extension Label where Title == Text, Icon == Image {
    init(_ title: LocalizedStringKey, {{label}}: {{IconEnum}}, _ style: {{IconStyleType}})   // the icon is decorative
}
extension {{IconEnum}} { var accessibilityLabel: String }                       // the same automatic label, for UIKit / AppKit
extension UIImage { static func {{label}}(_ icon: {{IconEnum}}, _ style: {{IconStyleType}}) -> UIImage }   // non-optional
extension NSImage { static func {{label}}(_ icon: {{IconEnum}}, _ style: {{IconStyleType}}) -> NSImage }   // non-optional
// each style product adds one constant, e.g. {{styleConsts}}
```

### Rules

- Case names are camelCase of the kebab name: `{{exName}}` is `.{{exNameCamel}}`{{iosStyleRule}}.
- A name that starts with a digit gets one underscore in front of its case (an identifier cannot start with a digit): `{{dName}}` is `.{{dSwift}}`, `Image({{label}}: .{{dSwift}}, .{{exACamel}})`; nothing else changes. `icons get {{dName}} --pack {{id}} --style {{exA}} --platform swiftui` prints it.
- The filled style of a family is a style of its own: `Image({{label}}: .{{exNameCamel}}, .{{exBCamel}})`; the selected state of an `outlined` UI is `.outlinedFill`, of `rounded` `.roundedFill`, of `sharp` `.sharpFill`.
- Names that are Swift keywords keep their name after the dot (`.import`, `.repeat`, `.case`); only the enum declaration needs backticks. Keyword-like names in this library: {{keywordNames}}.
- Images are template images already: colour with `.foregroundStyle(...)` / `tintColor`, never `.renderingMode(.template)`.
- {{iosTintRule}}
- {{iosSizeRule}}
- Accessibility, by how VoiceOver should treat the icon: next to visible text that already says it, use `Image({{decorativeLabel}}: .home, .{{exACamel}})` (or `Label(_:{{label}}:_:)`, which does that for you); an icon-only control needs a label: `Image({{label}}: .home, .{{exACamel}}, label: Text("Favorite"))` with a localized text, or `Image({{label}}: .home, .{{exACamel}})` for the automatic one ("home"). UIKit/AppKit: set the view's accessibility label from `{{IconEnum}}.accessibilityLabel` or your own string.
- Lookup by string works here (and only here): `{{IconEnum}}(rawValue: "{{exName}}")`.
- {{iosToggleRule}}

### Troubleshooting

- {{iosMissingStyleHint}}: the style product is not linked to this target; add the product and `import` it in that file.
- Blank or wrong colour: you applied `.renderingMode(.original)` or a fixed colour; remove it.
- Name not found: run `icons verify <name> --pack {{id}}`. This pack has no rename history (the npm package records no former names), so an old Material Icons name may not exist here: search for the intent (`icons search "<what it shows>" --pack {{id}}`).{{partialIos}}
