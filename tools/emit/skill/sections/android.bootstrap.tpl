## {{name}} (`{{id}}`, {{count}} icons, single style)

minSdk {{minSdk}}. Two artifacts, no style in their names:

{{androidArtifacts}}

- `{{drawableModule}}`: Vector Drawables, for the View system and XML. App code references `R.drawable`.
- `{{composeModule}}`: generated `ImageVector`s with no resource dependency, for Compose. The `{{Pascal}}Icons` object lives in it.
- A pure Compose app needs only `{{composeModule}}`; a View app needs only `{{drawableModule}}`.

Dependency (`icons get --pack {{id}}` prints the same lines for any icon):

{{androidDependency}}

### XML

```xml
<ImageView
    android:layout_width="{{size}}dp"
    android:layout_height="{{size}}dp"
    android:src="@drawable/{{id}}_heart"
    app:tint="?attr/colorOnSurface" />
```

Needs `xmlns:app="http://schemas.android.com/apk/res-auto"` on the root. The resource name is `{{id}}_<snake_case_name>` (`geo-alt` is `{{id}}_geo_alt`, `heart-fill` is `{{id}}_heart_fill`, `0-circle` is `{{dDrawable}}`: the pack prefix leads, so a name that starts with a digit needs no change). The drawable is {{size}}dp x {{size}}dp (drawn on a {{grid}} grid); size it with `layout_width` / `layout_height`.

### Views in code

```kotlin
import {{mavenGroup}}.{{id}}.R as {{Pascal}}R

imageView.setImageResource({{Pascal}}R.drawable.{{id}}_heart)
imageView.setImageResource(if (selected) {{Pascal}}R.drawable.{{id}}_heart_fill else {{Pascal}}R.drawable.{{id}}_heart)   // selected / active state: the -fill twin
```

### Compose

```kotlin
import {{mavenGroup}}.{{id}}.compose.{{Pascal}}Icons
import {{mavenGroup}}.{{id}}.compose.Heart
import {{mavenGroup}}.{{id}}.compose.HeartFill
import {{mavenGroup}}.{{id}}.compose.{{dCompose}}

Icon(
    imageVector = if (selected) {{Pascal}}Icons.HeartFill else {{Pascal}}Icons.Heart,   // outline by default, the -fill twin when selected
    contentDescription = "Favorite",
    tint = MaterialTheme.colorScheme.primary,
)
Icon(imageVector = {{Pascal}}Icons.{{dCompose}}, contentDescription = null)             // a name that starts with a digit (0-circle): one underscore
```

Accessors are PascalCase of the kebab name, one file each and lazily created: `geo-alt` is `{{Pascal}}Icons.GeoAlt`. Each icon needs its own import (`{{mavenGroup}}.{{id}}.compose.<Name>`); a name that starts with a digit gets one leading underscore (`_0Circle`, `_1SquareFill`, `_123`), a valid Kotlin and JVM identifier.

### Rules

- **No lookup by string.** Never build `"{{id}}_" + name` and resolve it with `getIdentifier` or reflection: it disables R8 resource shrinking. Always reference statically.
- **Single tint.** Tint with `app:tint` / `Icon(tint = ...)`. There is no stroke width and no second colour.
- **Outline by default, the `-fill` twin for the selected / active state** of the same control (`heart` / `heart-fill`): a plain if/else between the two references, both in the same module. `icons info <name> --pack {{id}}` names the twin; an icon with no twin keeps its one form and changes colour; never swap in another icon.
- Keyword-like names need no escaping (PascalCase / snake_case never collide): {{keywordNames}}.
- Give meaningful icons a `contentDescription` (string resource); use `contentDescription = null` / `@null` only when the icon is decorative (visible text next to it already says the same).

### Troubleshooting

- `Unresolved reference: Heart`: add the missing per-icon import, or the `{{composeModule}}` dependency. For a name that starts with a digit the import is `...compose._0Circle`, with the underscore.
- `Unresolved reference: drawable` on the aliased `R`: the `{{drawableModule}}` artifact is not on the module's classpath.
- Icon tinted wrong colour in XML: set `app:tint`, not `android:tint`, when using AppCompat/Material image views.
