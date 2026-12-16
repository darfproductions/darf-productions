import Foundation
import Security
import UIKit
import Capacitor
#if canImport(WidgetKit)
import WidgetKit
#endif

/// Widgets e ícono de la app (fase 6e).
/// - guardarWidget: guarda el resumen (JSON) en el llavero compartido con los widgets (grupo "DarfLlavero" del
///   Info.plist; no necesita App Group en el portal de Apple) y los refresca.
/// - cambiarIcono / iconoActual: íconos alternos "AppIcon-Dorado" (Club de Fans) y "AppIcon-Casa" (Casa DARF) y "AppIcon-Academy" (DARF Academy).
@objc(DarfNativoPlugin)
public class DarfNativoPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DarfNativoPlugin"
    public let jsName = "DarfNativo"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "guardarWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cambiarIcono", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "iconoActual", returnType: CAPPluginReturnPromise)
    ]

    static let iconos: [String: String] = ["dorado": "AppIcon-Dorado", "casa": "AppIcon-Casa", "academy": "AppIcon-Academy"]

    @objc func guardarWidget(_ call: CAPPluginCall) {
        guard let datos = call.getString("datos") else { return call.reject("Faltan los datos.") }
        guard let grupo = Bundle.main.object(forInfoDictionaryKey: "DarfLlavero") as? String else { return call.reject("Sin llavero compartido.") }
        let busqueda: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "darf.widget",
                                       kSecAttrAccount as String: "widget", kSecAttrAccessGroup as String: grupo]
        let valor: [String: Any] = [kSecValueData as String: Data(datos.utf8), kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
        var estado = SecItemUpdate(busqueda as CFDictionary, valor as CFDictionary)
        if estado == errSecItemNotFound { estado = SecItemAdd(busqueda.merging(valor) { $1 } as CFDictionary, nil) }
        guard estado == errSecSuccess else { return call.reject("No se pudo guardar (\(estado)).") }
        #if canImport(WidgetKit)
        if #available(iOS 14.0, *) { WidgetCenter.shared.reloadAllTimelines() }
        #endif
        call.resolve()
    }

    @objc func iconoActual(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let actual = UIApplication.shared.alternateIconName
            let nombre = DarfNativoPlugin.iconos.first(where: { $0.value == actual })?.key ?? "principal"
            call.resolve(["nombre": nombre])
        }
    }

    @objc func cambiarIcono(_ call: CAPPluginCall) {
        let nombre = call.getString("nombre") ?? "principal"
        let alterno = DarfNativoPlugin.iconos[nombre]
        DispatchQueue.main.async {
            guard UIApplication.shared.supportsAlternateIcons else { return call.reject("Este teléfono no permite cambiar el ícono.") }
            if UIApplication.shared.alternateIconName == alterno { return call.resolve(["nombre": nombre]) }
            UIApplication.shared.setAlternateIconName(alterno) { error in
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve(["nombre": nombre]) }
            }
        }
    }
}
