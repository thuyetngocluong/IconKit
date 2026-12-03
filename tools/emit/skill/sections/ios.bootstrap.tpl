## {{name}} (`{{id}}`, {{count}} icons, single style)

One SwiftPM product, **`{{swiftProduct}}`**, one import. {{name}} has a single style, so there is no style argument and no style type: the call is `Image({{id}}: .heart)`. Linking it adds its own Asset Catalog (vector SVG, template rendering). The artwork is {{grid}} x {{grid}}: an image is {{size}} pt wide.

Dependency (once per project; `icons get --pack {{id}}` prints the same lines for any icon):

{{iosDependency}}

In Xcode: File > Add Package Dependencies (Add Local for a checkout), then tick `{{swiftProduct}}` for the app target.

### Usage

```swift
import {{swiftProduct}}

// SwiftUI
Image({{id}}: .heart)                                  // icon-only control: automatic label "heart"
    .foregroundStyle(.pink)
Image({{id}}: .geoAlt, label: Text("Vị trí"))          // your own, ideally localized, label
Image(decorative{{Pascal}}: .gear)                       // next to visible text: hidden from VoiceOver
Label("Cài đặt", {{id}}: .gear)                          // icon next to a visible title: the icon is decorative
Image({{id}}: .{{dSwift}})                                // a name that starts with a digit (0-circle): one underscore

// outline by default, the -fill twin for the selected / active state: one control, two states
Image({{id}}: isSelected ? .heartFill : .heart)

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
    init({{id}}: {{Pascal}}Icon)                              // automatic label: the name with hyphens as spaces ("geo alt")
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

- Case names are camelCase of the kebab name: `geo-alt` is `.geoAlt`, `heart-fill` is `.heartFill`. There is no style member to add.
- **A name that starts with a digit gets one underscore** (an identifier cannot start with a digit): `0-circle` is `._0Circle`, `1-square-fill` is `._1SquareFill`, `123` is `._123`. The raw value stays `0-circle`, so `{{Pascal}}Icon(rawValue: "0-circle")` works.
- **Outline and filled are two cases of one enum**, so a ternary on the icon argument compiles (`Image({{id}}: isSelected ? .heartFill : .heart)`). Use the outline case by default and the `-fill` case for the selected state; `icons info <name> --pack {{id}}` names the twin; an icon with no twin keeps its one form and changes colour.
- Names that are Swift keywords keep their name after the dot (`.import`, `.repeat`); only the enum declaration needs backticks. Keyword-like names in {{name}}: {{keywordNames}}.
- Images are template images already: colour with `.foregroundStyle(...)` / `tintColor`, never `.renderingMode(.template)`. Colour is one tint; there is no stroke width and no second colour.
- The artwork is a {{grid}} x {{grid}} grid shown at {{size}} pt: size it with `.resizable().frame(width:height:)` in SwiftUI, or with the image view's constraints in UIKit/AppKit.
- Accessibility: next to visible text that already says it, use `Image(decorative{{Pascal}}: .heart)` (or `Label(_:{{id}}:)`); an icon-only control needs a label: `Image({{id}}: .heart, label: Text("Favorite"))` with a localized text, or `Image({{id}}: .heart)` for the automatic one ("heart").
- Lookup by string works here (and only here): `{{Pascal}}Icon(rawValue: "geo-alt")`.

### Troubleshooting

- `No such module '{{swiftProduct}}'`: the product is not linked to this target.
- Blank or wrong colour: you applied `.renderingMode(.original)` or a fixed colour; remove it.
- Name not found: run `icons verify <name> --pack {{id}}`; old upstream names map to current ones. For a name that starts with a digit, copy the spelling `get` prints.
