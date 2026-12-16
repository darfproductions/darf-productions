# Agrega al proyecto de Xcode la extensión de widgets (DarfWidgets) y los íconos alternos de la app.
# Se corre una vez (ya quedó aplicado en App.xcodeproj); es idempotente por si hay que repetirlo:
#   gem install xcodeproj && ruby app/scripts/agregar-widgets.rb
require "xcodeproj"

ruta = File.expand_path("../ios/App/App.xcodeproj", __dir__)
proyecto = Xcodeproj::Project.open(ruta)
app = proyecto.targets.find { |t| t.name == "App" }

# Íconos alternos (catálogo de imágenes): Xcode llena CFBundleAlternateIcons solo.
app.build_configurations.each do |c|
  c.build_settings["ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES"] = "AppIcon-Dorado AppIcon-Casa AppIcon-Academy"
  c.build_settings["ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS"] = "NO"
end

unless proyecto.targets.any? { |t| t.name == "DarfWidgets" }
  w = proyecto.new_target(:app_extension, "DarfWidgets", :ios, "15.0", nil, :swift)
  grupo = proyecto.main_group.find_subpath("DarfWidgets", true)
  grupo.set_source_tree("<group>")
  grupo.set_path("DarfWidgets")
  w.add_file_references([grupo.new_reference("DarfWidgets.swift")])
  grupo.new_reference("Info.plist")
  grupo.new_reference("DarfWidgets.entitlements")
  # WidgetKit y SwiftUI se enlazan solos (autolink de Swift). Se quita el Foundation que agrega
  # new_target porque apunta a una versión fija del SDK y rompería con otro Xcode.
  fw = w.frameworks_build_phase
  fw.files.dup.each { |f| r = f.file_ref; fw.remove_build_file(f); r.remove_from_project if r && r.build_files.empty? }
  proyecto.main_group.children.select { |g| g.display_name == "Frameworks" && g.recursive_children.none? { |c| c.is_a?(Xcodeproj::Project::Object::PBXFileReference) } }.each { |g| g.recursive_children.each(&:remove_from_project); g.remove_from_project }

  w.build_configurations.each do |c|
    s = c.build_settings
    s["PRODUCT_BUNDLE_IDENTIFIER"] = "com.darfproductions.app.widgets"
    s["PRODUCT_NAME"] = "$(TARGET_NAME)"
    s["INFOPLIST_FILE"] = "DarfWidgets/Info.plist"
    s["CODE_SIGN_ENTITLEMENTS"] = "DarfWidgets/DarfWidgets.entitlements"
    s["CODE_SIGN_STYLE"] = "Automatic"
    s["SWIFT_VERSION"] = "5.0"
    s["IPHONEOS_DEPLOYMENT_TARGET"] = "15.0"
    s["TARGETED_DEVICE_FAMILY"] = "1,2"
    s["MARKETING_VERSION"] = "1.0"
    s["CURRENT_PROJECT_VERSION"] = "1"
    s["GENERATE_INFOPLIST_FILE"] = "NO"
    s["SKIP_INSTALL"] = "YES"
    s["LD_RUNPATH_SEARCH_PATHS"] = ["$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks"]
    s["APPLICATION_EXTENSION_API_ONLY"] = "YES"
  end

  # La app depende de la extensión y la lleva dentro (PlugIns).
  app.add_dependency(w)
  fase = app.new_copy_files_build_phase("Embed Foundation Extensions")
  fase.symbol_dst_subfolder_spec = :plug_ins
  arch = fase.add_file_reference(w.product_reference)
  arch.settings = { "ATTRIBUTES" => ["RemoveHeadersOnCopy"] }
end

proyecto.save
puts "Listo: #{proyecto.targets.map(&:name).join(', ')}"
