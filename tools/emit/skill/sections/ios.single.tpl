## {{name}} (`{{id}}`, {{count}} icons, single style)

One SwiftPM product, **`{{swiftProduct}}`**, one import. {{name}} has a single style, so there is no style argument and no style type: the call is `Image({{id}}: .heart)`. Linking it adds its own Asset Catalog (vector SVG, template rendering).

Dependency (once per project; `icons get --pack {{id}}` prints the same lines for any icon):

{{iosDependency}}

In Xcode: File > Add Package Dependencies (Add Local for a checkout), then tick `{{swiftProduct}}` for the app target.

### Usage

```swift
import {{swiftProduct}}

// SwiftUI
Image({{id}}: .heart)                                  // icon-only control: automatic label "heart"
    .foregroundStyle(.pink)
Image({{id}}: .mapPin, label: Text("Vị trí"))          // your own, ideally localized, label
Image(decorative{{Pascal}}: .mapPin)                   // next to visible text: hidden from VoiceOver
Label("Favorites", {{id}}: .heart)                     // icon next to a visible title: the icon is decorative

// UIKit
imageView.image = UIImage.{{id}}(.heart)
imageView.tintColor = .systemPink
imageView.accessibilityLabel = {{Pascal}}Icon.heart.accessibilityLabel   // icon-only control; UIImage itself carries no label

// AppKit
imageView.image = NSImage.{{id}}(.heart)
imageView.contentTintColor = .systemPink
imageView.setAccessibilityLabel({{Pascal}}Icon.heart.accessibilityLabel)
```

Public API, all in `{{swiftProduct}}`:

```swift
public enum {{Pascal}}Icon: String, CaseIterable, Sendable   // rawValue is the kebab name
extension Image {
    init({{id}}: {{Pascal}}Icon)                              // automatic label: the name with hyphens as spaces ("map pin")
    init({{id}}: {{Pascal}}Icon, label: Text)                 // your own, ideally localized, label
    init(decorative{{Pascal}}: {{Pascal}}Icon)                // hidden from VoiceOver
}
extension Label where Title == Text, Icon == Image {
    init(_ title: LocalizedStringKey, {{id}}: {{Pascal}}Icon) // the icon is decorative
}
extension {{Pascal}}Icon { var accessibilityLabel: String }  // the same automatic label, for UIKit / AppKit
extension UIImage { static func {{id}}(_ icon: {{Pascal}}Icon) -> UIImage }   // non-optional
extension NSImage { static func {{id}}(_ icon: {{Pascal}}Icon) -> NSImage }   // non-optional
```

### Rules

- Case names are camelCase of the kebab name: `map-pin` is `.mapPin`. There is no style member to add.
- Names that are Swift keywords keep their name after the dot (`.import`, `.repeat`); only the enum declaration needs backticks. Keyword-like names in {{name}}: {{keywordNames}}.
- Images are template images already: colour with `.foregroundStyle(...)` / `tintColor`, never `.renderingMode(.template)`.
- Stroke width ({{strokeWidth}}) is fixed and cannot be changed at runtime on native.
- The artwork is a 24 x 24 grid: size it with `.resizable().frame(width:height:)` in SwiftUI, or with the image view's constraints in UIKit/AppKit.
- Accessibility: next to visible text that already says it, use `Image(decorative{{Pascal}}: .heart)` (or `Label(_:{{id}}:)`); an icon-only control needs a label: `Image({{id}}: .heart, label: Text("Favorite"))` with a localized text, or `Image({{id}}: .heart)` for the automatic one ("heart").
- Lookup by string works here (and only here): `{{Pascal}}Icon(rawValue: "map-pin")`.

### Troubleshooting

- `No such module '{{swiftProduct}}'`: the product is not linked to this target.
- Blank or wrong colour: you applied `.renderingMode(.original)` or a fixed colour; remove it.
- Name not found: run `icons verify <name> --pack {{id}}`; old upstream names map to current ones.
