import HeroiconsOutline // re-exports HeroiconsCore (Heroicon, HeroiconStyle, Image(heroicon:))
import LucideIcons
import PhosphorIconsRegular // re-exports PhosphorIconsCore
import SolarIconsLinear // re-exports SolarIconsCore (SolarIcon, SolarIconStyle, Image(solar:))
import TablerIconsOutline // re-exports TablerIconsCore
import SwiftUI

struct GalleryView: View {
    @StateObject private var model = GalleryViewModel()
    /// `-detail heart` opens that icon's detail view at launch (reproducible screenshots).
    @State private var path: [GalleryIcon] = []

    var body: some View {
        NavigationStack(path: $path) {
            IconGrid(model: model)
                .navigationTitle(model.pack.galleryTitle)
                #if os(iOS)
                .navigationBarTitleDisplayMode(.inline)
                // The bar always has its own backdrop. Without this the bar draws one only while the system's scroll-edge tracking says
                // the grid is scrolled; in the frames where it says "at top" the grid cells ran, sharp and full-brightness, under the clock
                // and the title.
                .toolbarBackground(.visible, for: .navigationBar)
                #endif
                .searchable(text: $model.search, prompt: "Search \(GalleryViewModel.formatted(count: model.iconCount)) icons")
                .navigationDestination(for: GalleryIcon.self) { icon in
                    IconDetailView(icon: icon, model: model)
                }
                // The controls live inside the safe area, above the home indicator.
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    ControlsBar(model: model)
                }
        }
        .onAppear {
            // `-detail heart` opens that icon's detail view in the selected pack.
            if path.isEmpty, let raw = UserDefaults.standard.string(forKey: "detail"),
               let icon = GalleryIcon(pack: model.pack, rawValue: raw), icon.exists(in: model.style) {
                path = [icon]
            }
        }
    }
}

private struct IconGrid: View {
    @ObservedObject var model: GalleryViewModel

    var body: some View {
        let icons = model.icons
        let cell = max(model.size + 28, 64)
        ScrollView {
            // A style that covers only part of the pack (Tabler filled) says how many icons it has; the grid below holds only those.
            if let note = model.style.coverageNote {
                Text(note)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                    .accessibilityIdentifier("coverageNote")
            }
            if icons.isEmpty {
                Text("No icons match \"\(model.search)\"")
                    .foregroundStyle(.secondary)
                    .padding(.top, 48)
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: cell, maximum: cell + 24), spacing: 8)], spacing: 8) {
                    ForEach(icons) { icon in
                        NavigationLink(value: icon) {
                            IconCell(icon: icon, model: model)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
            }
        }
        // Another pack, style or query is another list: start at its top. (A ScrollView keeps its offset when its content changes, so after
        // Solar, Material opened part-way down and the best matches of a new query sat off screen.) Pushing the detail screen and coming back
        // changes none of the three, so the position stays.
        .id("\(model.style.id)|\(GallerySearch.normalize(model.search))")
    }
}

private struct IconCell: View {
    let icon: GalleryIcon
    @ObservedObject var model: GalleryViewModel

    var body: some View {
        VStack(spacing: 6) {
            // Decorative: the cell below is one accessibility element labelled with the icon name.
            GalleryIconImage(icon: icon, style: model.style, decorative: true)
                .scaledToFit()
                .frame(width: model.size, height: model.size)
                .foregroundStyle(model.tint)
            Text(icon.name)
                .font(.system(size: 9))
                .lineLimit(1)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, minHeight: max(model.size + 28, 64))
        .padding(.vertical, 4)
        .background(Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(icon.accessibilityLabel)
    }
}

private struct ControlsBar: View {
    @ObservedObject var model: GalleryViewModel

    /// Minimum tap target (HIG): every interactive control below is at least this big.
    private let target: CGFloat = 44

    var body: some View {
        VStack(spacing: 4) {
            PackSwitcher(model: model, target: target)
            HStack {
                // A pack without styles (Lucide, Bootstrap) has nothing to pick here.
                if model.pack.hasStyles {
                    // A Menu (not a bare Picker) so the whole 44 pt row is the tap target.
                    Menu {
                        Picker("Style", selection: $model.style) {
                            ForEach(GalleryStyle.all(model.pack)) { style in
                                Text(style.title).tag(style)
                            }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Text(model.style.title)
                            Image(systemName: "chevron.up.chevron.down").font(.footnote)
                        }
                        .frame(minHeight: target)
                        .contentShape(Rectangle())
                    }
                    .menuIndicator(.hidden)
                    .accessibilityLabel("Style")
                    .accessibilityValue(model.style.title)
                    .accessibilityIdentifier("stylePicker")
                } else {
                    Text("\(model.pack.title): one style")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .frame(minHeight: target)
                }
                Spacer()
                Text("\(Int(model.size)) pt")
                    .font(.footnote.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
            HStack(spacing: 0) {
                ForEach(Array(GalleryViewModel.swatches.enumerated()), id: \.offset) { index, color in
                    Button {
                        model.tint = color
                    } label: {
                        // 24 pt swatch inside a 44 x 44 tap target.
                        Circle().fill(color).frame(width: 24, height: 24)
                            .frame(width: target, height: target)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Tint swatch \(index + 1)")
                    .accessibilityIdentifier("swatch\(index)")
                }
                ColorPicker("Tint", selection: $model.tint, supportsOpacity: false)
                    .labelsHidden()
                    #if os(iOS)
                    // The system well is ~28 pt; scaling it (hit area included) brings it to the 44 pt minimum.
                    .scaleEffect(target / 28)
                    .frame(width: target, height: target)
                    #endif
                Spacer(minLength: 0)
            }
            HStack(spacing: 12) {
                // (Tabler's partial `filled` style has no ruler: the control icon is drawn in the pack's default style then)
                GalleryIconImage(icon: GalleryIcon(pack: model.pack, name: model.pack.sizeIconName), style: model.style.tablerFilled != nil ? model.pack.defaultStyle : model.style, decorative: true)
                    .frame(width: 18, height: 18)
                    .foregroundStyle(.secondary)
                Slider(value: $model.size, in: 16...64, step: 2)
                    .frame(minHeight: target)
                    .accessibilityLabel("Icon size")
                    .accessibilityIdentifier("sizeSlider")
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 6)
        .background(.bar)
    }
}

/// Pack switcher: one chip per pack in a horizontally scrolling row, so it stays usable however many packs the gallery links
/// (seven are planned) on an iPhone-wide screen. Each chip is a 44 pt tap target; the selected one is scrolled into view.
private struct PackSwitcher: View {
    @ObservedObject var model: GalleryViewModel
    let target: CGFloat

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(GalleryPack.allCases) { pack in
                        Button {
                            model.pack = pack
                        } label: {
                            Text(pack.title)
                                .font(.subheadline.weight(model.pack == pack ? .semibold : .regular))
                                .padding(.horizontal, 14)
                                .frame(minHeight: target)
                                .foregroundStyle(model.pack == pack ? Color.white : Color.primary)
                                .background(model.pack == pack ? Color.accentColor : Color.secondary.opacity(0.15), in: Capsule())
                                .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .id(pack)
                        .accessibilityAddTraits(model.pack == pack ? .isSelected : [])
                        .accessibilityIdentifier("pack-\(pack.rawValue)")
                    }
                }
                .padding(.horizontal, 1)
            }
            .accessibilityLabel("Icon pack")
            .accessibilityIdentifier("packPicker")
            // (onReceive, not onChange: the two-parameter onChange needs iOS 17 and the sample supports iOS 16)
            .onReceive(model.$pack.dropFirst()) { pack in
                withAnimation { proxy.scrollTo(pack, anchor: .center) }
            }
            .onAppear { proxy.scrollTo(model.pack, anchor: .center) }
        }
        .frame(height: target)
    }
}
