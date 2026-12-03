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
    android:layout_width="24dp"
    android:layout_height="24dp"
    android:src="@drawable/{{id}}_heart"
    app:tint="?attr/colorOnSurface" />
```

Needs `xmlns:app="http://schemas.android.com/apk/res-auto"` on the root. The resource name is `{{id}}_<snake_case_name>` (`map-pin` is `{{id}}_map_pin`).

### Views in code

```kotlin
import {{mavenGroup}}.{{id}}.R as {{Pascal}}R

imageView.setImageResource({{Pascal}}R.drawable.{{id}}_heart)
```

### Compose

```kotlin
import {{mavenGroup}}.{{id}}.compose.{{Pascal}}Icons
import {{mavenGroup}}.{{id}}.compose.Heart

Icon(
    imageVector = {{Pascal}}Icons.Heart,
    contentDescription = "Favorite",
    tint = MaterialTheme.colorScheme.primary,
)
```

Accessors are PascalCase of the kebab name, one file each and lazily created: `map-pin` is `{{Pascal}}Icons.MapPin`. Each icon needs its own import (`{{mavenGroup}}.{{id}}.compose.<Name>`).

### Rules

- **No lookup by string.** Never build `"{{id}}_" + name` and resolve it with `getIdentifier` or reflection: it disables R8 resource shrinking. Always reference statically.
- **Single tint, fixed stroke.** Tint with `app:tint` / `Icon(tint = ...)`; the stroke width ({{strokeWidth}}) cannot change at runtime.
- Keyword-like names need no escaping (PascalCase / snake_case never collide): {{keywordNames}}.
- Give meaningful icons a `contentDescription` (string resource); use `contentDescription = null` / `@null` only when the icon is decorative (visible text next to it already says the same).

### Troubleshooting

- `Unresolved reference: Heart`: add the missing per-icon import, or the `{{composeModule}}` dependency.
- `Unresolved reference: drawable` on the aliased `R`: the `{{drawableModule}}` artifact is not on the module's classpath.
- Icon tinted wrong colour in XML: set `app:tint`, not `android:tint`, when using AppCompat/Material image views.
