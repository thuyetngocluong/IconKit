package dev.iconkit.sample.gallery

/** Copy-paste snippets shown in the detail sheet. Names follow the same rules as tools/lib/naming.mjs. */
internal object Snippets {
    /** One underscore in front when the identifier would start with a digit (`0-circle` -> `_0Circle`), like naming.digitSafe. */
    private fun pascal(name: String) = name.split('-').joinToString("") { part -> part.replaceFirstChar { it.uppercase() } }.let { if (it.first().isDigit()) "_$it" else it }

    /** `SolarBold`, `HeroiconsMicro`, ... for a pack with styles; `LucideR` for a single-style pack (as the skill CLI prints it). */
    private fun rAlias(style: GalleryStyle) = style.packName + if (style.hasStyles) style.label.replace(" ", "") else "R"

    fun drawableName(style: GalleryStyle, name: String) = style.drawablePrefix + name.replace('-', '_') + style.drawableSuffix

    fun xml(style: GalleryStyle, name: String) = """
        <ImageView
            android:layout_width="${style.designSize}dp"
            android:layout_height="${style.designSize}dp"
            android:src="@drawable/${drawableName(style, name)}"
            app:tint="?attr/colorOnSurface" />
    """.trimIndent()

    fun view(style: GalleryStyle, name: String) = """
        import ${style.drawableNamespace}.R as ${rAlias(style)}

        imageView.setImageResource(${rAlias(style)}.drawable.${drawableName(style, name)})
    """.trimIndent()

    fun compose(style: GalleryStyle, name: String) = """
        import ${style.corePackage}.${style.composeObject.substringBefore('.')}
        import ${style.composePackage}.${pascal(name)}

        Icon(
            imageVector = ${style.composeObject}.${pascal(name)},
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
        )
    """.trimIndent()

    fun dependencies(style: GalleryStyle) = """
        implementation("${style.drawableCoordinate}")  // View / XML
        implementation("${style.composeCoordinate}")   // Compose
    """.trimIndent()
}
