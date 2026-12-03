## {{name}} (`{{id}}`, {{count}} icons x {{styleCount}} styles)

minSdk {{minSdk}}. Two artifact families, one artifact per style, so an app pays only for the styles it links:

{{androidArtifacts}}

- `{{id}}-drawable-<style>`: Vector Drawables, for the View system and XML. App code references `R.drawable`.
- `{{id}}-compose-<style>`: generated `ImageVector`s with no resource dependency, for Compose. `{{id}}-compose-core` holds the `{{Collection}}` object they hang off.
- A pure Compose app needs only `{{id}}-compose-*`; a View app needs only `{{id}}-drawable-*`.

Dependency (`icons get` prints the same lines for any icon and style):

{{androidDependency}}

### XML

```xml
<ImageView
    android:layout_width="{{sizeB}}dp"
    android:layout_height="{{sizeB}}dp"
    android:src="@drawable/{{id}}_heart_{{exBSnake}}"
    app:tint="?attr/colorOnSurface" />
```

Needs `xmlns:app="http://schemas.android.com/apk/res-auto"` on the root. The resource name is `{{id}}_<snake_case_name>_<style_snake_case>` ({{androidResourceRule}}).

### Views in code

```kotlin
import {{mavenGroup}}.{{id}}.{{exBFlat}}.R as {{Pascal}}{{exBPascal}}

imageView.setImageResource({{Pascal}}{{exBPascal}}.drawable.{{id}}_heart_{{exBSnake}})
```

The `R` class is per style module (package segment: the style id without hyphens), so alias it when you use more than one style.

### Compose

```kotlin
import {{mavenGroup}}.{{id}}.compose.{{Collection}}
import {{mavenGroup}}.{{id}}.compose.{{exBFlat}}.Heart

Icon(
    imageVector = {{Collection}}.{{exBPascal}}.Heart,
    contentDescription = "Favorite",
    tint = MaterialTheme.colorScheme.primary,
)
```

Accessors are PascalCase of the kebab name, one file each and lazily created: {{androidAccessorRule}}. Each icon needs its own import (`...compose.<style>.<Name>`).

### Rules

- **No lookup by string.** Never build `"{{id}}_" + name` and resolve it with `getIdentifier` or reflection: it disables R8 resource shrinking. Always reference statically.
- {{androidTintRule}}
{{androidSizeRule}}- Keyword-like names need no escaping (PascalCase / snake_case never collide): {{keywordNames}}.
- {{androidToggleRule}}
- Give meaningful icons a `contentDescription` (string resource); use `contentDescription = null` / `@null` only when the icon is decorative (visible text next to it already says the same).

### Troubleshooting

- `Unresolved reference: Heart`: add the missing per-icon import, or the style's `{{id}}-compose-<style>` dependency.
- `Unresolved reference: drawable` on the aliased `R`: the `{{id}}-drawable-<style>` artifact is not on the module's classpath.
- Icon tinted wrong colour in XML: set `app:tint`, not `android:tint`, when using AppCompat/Material image views.{{partialAndroid}}
