import Foundation
import UIKit
import Capacitor
#if canImport(WidgetKit)
import WidgetKit
#endif

/// Widgets e ícono de la app (fase 6e).
/// - guardarWidget: guarda el resumen (JSON) en el App Group que comparten la app y los widgets, y los refresca.
/// - cambiarIcono / iconoActual: íconos alternos "AppIcon-Dorado" (Club de Fans) y "AppIcon-Casa" (Casa DARF).
@objc(DarfNativoPlugin)
public class DarfNativoPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DarfNativoPlugin"
    public let jsName = "DarfNativo"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "guardarWidget", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cambiarIcono", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "iconoActual", returnType: CAPPluginReturnPromise)
    ]

    static let grupo = "group.com.darfproductions.app"
    static let iconos: [String: String] = ["dorado": "AppIcon-Dorado", "casa": "AppIcon-Casa"]

    @objc func guardarWidget(_ call: CAPPluginCall) {
        guard let datos = call.getString("datos") else { return call.reject("Faltan los datos.") }
        guard let defaults = UserDefaults(suiteName: DarfNativoPlugin.grupo) else { return call.reject("Sin App Group.") }
        defaults.set(datos, forKey: "widget")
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
