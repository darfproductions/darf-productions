import Foundation
import Security
import UIKit
import Capacitor
#if canImport(WidgetKit)
import WidgetKit
#endif
#if canImport(ActivityKit)
import ActivityKit
#endif

#if canImport(ActivityKit)
/// Modo puerta en vivo (pantalla de bloqueo e isla dinámica). Debe ser igual al de DarfWidgets.swift: mismo nombre y campos.
@available(iOS 16.1, *)
public struct PuertaAtributos: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var entraron: Int
        public var vendidos: Int
        public var actualizado: Date
    }
    public var obra: String
    public var funcion: Date
    public var liga: String
}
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
        CAPPluginMethod(name: "iconoActual", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "puertaIniciar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "puertaTerminar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vidrioDisponible", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vidrio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "menu", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "aviso", returnType: CAPPluginReturnPromise)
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

    /// Modo puerta: arranca (o actualiza) la actividad en vivo de esa función; si había otra función, la cierra.
    /// Se queda hasta 3 horas después de que empieza la función.
    @objc func puertaIniciar(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { return call.resolve(["activa": false]) }
            let obra = call.getString("obra") ?? "Puerta"
            let liga = call.getString("liga") ?? "/equipo"
            let funcion = Date(timeIntervalSince1970: (call.getDouble("funcion") ?? Date().timeIntervalSince1970 * 1000) / 1000)
            let estado = PuertaAtributos.ContentState(entraron: call.getInt("entraron") ?? 0, vendidos: call.getInt("vendidos") ?? 0, actualizado: Date())
            let fin = funcion.addingTimeInterval(3 * 3600)
            let contenido = ActivityContent(state: estado, staleDate: fin)
            Task {
                var sigue = false
                for a in Activity<PuertaAtributos>.activities {
                    if a.attributes.obra == obra && a.attributes.funcion == funcion && Date() < fin {
                        await a.update(contenido)
                        sigue = true
                    } else {
                        await a.end(nil, dismissalPolicy: .immediate)
                    }
                }
                if !sigue && Date() < fin {
                    _ = try? Activity.request(attributes: PuertaAtributos(obra: obra, funcion: funcion, liga: liga), content: contenido, pushType: nil)
                }
                call.resolve(["activa": Date() < fin])
            }
            return
        }
        #endif
        call.resolve(["activa": false])
    }

    @objc func puertaTerminar(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task {
                for a in Activity<PuertaAtributos>.activities { await a.end(nil, dismissalPolicy: .immediate) }
                call.resolve()
            }
            return
        }
        #endif
        call.resolve()
    }

    // MARK: Liquid Glass nativo (iOS 26)
    // La app dibuja sus pantallas en web; los controles que flotan encima (pestañas, barra de arriba, botón de compra…)
    // se dibujan aquí con el vidrio de iOS 26 en el mismo lugar, y cada toque se le avisa a la app ("vidrioToque").

    private var capaVidrio: AnyObject?
    private var avisoActual: AnyObject?

    @objc func vidrioDisponible(_ call: CAPPluginCall) {
        if #available(iOS 26.0, *) { call.resolve(["disponible": true]) } else { call.resolve(["disponible": false]) }
    }

    @objc func vidrio(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return call.resolve() }
        let piezas = call.getArray("piezas", JSObject.self) ?? []
        let oscuro = call.getBool("oscuro") ?? true
        DispatchQueue.main.async {
            guard let vista = self.bridge?.viewController?.view else { return call.resolve() }
            let capa: CapaVidrio
            if let c = self.capaVidrio as? CapaVidrio { capa = c } else {
                capa = CapaVidrio(frame: vista.bounds)
                capa.autoresizingMask = [.flexibleWidth, .flexibleHeight]
                capa.alToque = { [weak self] id, indice in self?.notifyListeners("vidrioToque", data: ["id": id, "indice": indice]) }
                vista.addSubview(capa)
                self.capaVidrio = capa
            }
            vista.bringSubviewToFront(capa)
            capa.overrideUserInterfaceStyle = oscuro ? .dark : .light
            capa.poner(piezas)
            call.resolve()
        }
    }

    /// Menú de opciones del sistema (en iOS 26, con vidrio). Regresa el índice elegido o -1 si se canceló.
    @objc func menu(_ call: CAPPluginCall) {
        let titulo = call.getString("titulo")
        let mensaje = call.getString("mensaje")
        let opciones = call.getArray("opciones", String.self) ?? []
        let actual = call.getInt("actual") ?? -1
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { return call.resolve(["indice": -1]) }
            let hoja = UIAlertController(title: titulo, message: mensaje, preferredStyle: .actionSheet)
            for (i, texto) in opciones.enumerated() {
                hoja.addAction(UIAlertAction(title: i == actual ? texto + " · actual" : texto, style: .default) { _ in call.resolve(["indice": i]) })
            }
            hoja.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in call.resolve(["indice": -1]) })
            if let pop = hoja.popoverPresentationController {
                pop.sourceView = vc.view
                pop.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1)
            }
            vc.present(hoja, animated: true)
        }
    }

    /// Aviso corto (iOS 26): una cápsula de vidrio que baja desde arriba y se va sola. Sin iOS 26 regresa
    /// mostrado=false y la página enseña el suyo.
    @objc func aviso(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else { return call.resolve(["mostrado": false]) }
        let texto = call.getString("texto") ?? ""
        let simbolo = call.getString("simbolo") ?? "checkmark.circle.fill"
        let error = call.getBool("error") ?? false
        let oscuro = call.getBool("oscuro") ?? true
        DispatchQueue.main.async {
            guard let vista = self.bridge?.viewController?.view, !texto.isEmpty else { return call.resolve(["mostrado": false]) }
            (self.avisoActual as? UIView)?.removeFromSuperview()
            let capsula = AvisoVidrio(texto: texto, simbolo: simbolo, error: error)
            capsula.overrideUserInterfaceStyle = oscuro ? .dark : .light
            self.avisoActual = capsula
            capsula.mostrar(en: vista)
            UINotificationFeedbackGenerator().notificationOccurred(error ? .error : .success)
            call.resolve(["mostrado": true])
        }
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


// MARK: - Aviso

@available(iOS 26.0, *)
final class AvisoVidrio: UIView {
    private let vidrio = UIVisualEffectView(effect: UIGlassEffect(style: .regular))
    private var yendo = false

    init(texto: String, simbolo: String, error: Bool) {
        super.init(frame: .zero)
        vidrio.layer.cornerCurve = .continuous
        vidrio.clipsToBounds = true
        vidrio.translatesAutoresizingMaskIntoConstraints = false
        addSubview(vidrio)
        let icono = UIImageView(image: UIImage(systemName: simbolo, withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .semibold)))
        icono.tintColor = error ? .systemRed : .systemGreen
        icono.setContentHuggingPriority(.required, for: .horizontal)
        let etiqueta = UILabel()
        etiqueta.text = texto
        etiqueta.font = .systemFont(ofSize: 15, weight: .semibold)
        etiqueta.textColor = .label
        etiqueta.numberOfLines = 2
        let pila = UIStackView(arrangedSubviews: [icono, etiqueta])
        pila.axis = .horizontal
        pila.spacing = 10
        pila.alignment = .center
        pila.translatesAutoresizingMaskIntoConstraints = false
        vidrio.contentView.addSubview(pila)
        NSLayoutConstraint.activate([
            vidrio.leadingAnchor.constraint(equalTo: leadingAnchor), vidrio.trailingAnchor.constraint(equalTo: trailingAnchor),
            vidrio.topAnchor.constraint(equalTo: topAnchor), vidrio.bottomAnchor.constraint(equalTo: bottomAnchor),
            pila.leadingAnchor.constraint(equalTo: vidrio.contentView.leadingAnchor, constant: 18),
            pila.trailingAnchor.constraint(equalTo: vidrio.contentView.trailingAnchor, constant: -20),
            pila.topAnchor.constraint(equalTo: vidrio.contentView.topAnchor, constant: 13),
            pila.bottomAnchor.constraint(equalTo: vidrio.contentView.bottomAnchor, constant: -13),
        ])
        let quitar = UISwipeGestureRecognizer(target: self, action: #selector(irse))
        quitar.direction = .up
        addGestureRecognizer(quitar)
        addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(irse)))
    }
    required init?(coder: NSCoder) { fatalError() }

    override func layoutSubviews() {
        super.layoutSubviews()
        vidrio.layer.cornerRadius = min(bounds.height / 2, 28)
    }

    func mostrar(en vista: UIView) {
        translatesAutoresizingMaskIntoConstraints = false
        vista.addSubview(self)
        NSLayoutConstraint.activate([
            centerXAnchor.constraint(equalTo: vista.centerXAnchor),
            topAnchor.constraint(equalTo: vista.safeAreaLayoutGuide.topAnchor, constant: 6),
            widthAnchor.constraint(lessThanOrEqualTo: vista.widthAnchor, constant: -32),
        ])
        vista.layoutIfNeeded()
        transform = CGAffineTransform(translationX: 0, y: -(frame.maxY + 20)).scaledBy(x: 0.9, y: 0.9)
        UIView.animate(withDuration: 0.55, delay: 0, usingSpringWithDamping: 0.78, initialSpringVelocity: 0.4) { self.transform = .identity }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3.2) { [weak self] in self?.irse() }
    }

    @objc func irse() {
        guard superview != nil, !yendo else { return }
        yendo = true
        UIView.animate(withDuration: 0.3, animations: {
            self.transform = CGAffineTransform(translationX: 0, y: -(self.frame.maxY + 20))
            self.alpha = 0
        }, completion: { _ in self.removeFromSuperview() })
    }
}

// MARK: - Capa de vidrio

/// Deja pasar los toques a la página salvo donde hay una pieza.
@available(iOS 26.0, *)
final class CapaVidrio: UIView {
    var alToque: ((String, Int) -> Void)?
    private var piezas: [String: PiezaVidrio] = [:]

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let v = super.hitTest(point, with: event)
        return v === self ? nil : v
    }

    func poner(_ datos: [JSObject]) {
        var vistas = Set<String>()
        for d in datos {
            guard let id = d["id"] as? String, let tipo = d["tipo"] as? String else { continue }
            vistas.insert(id)
            let pieza: PiezaVidrio
            if let p = piezas[id], p.tipo == tipo { pieza = p } else {
                piezas[id]?.removeFromSuperview()
                pieza = PiezaVidrio(id: id, tipo: tipo)
                pieza.alToque = { [weak self] i, n in self?.alToque?(i, n) }
                pieza.alpha = 0
                addSubview(pieza)
                piezas[id] = pieza
            }
            pieza.actualizar(d)
        }
        for (id, p) in piezas where !vistas.contains(id) {
            piezas[id] = nil
            UIView.animate(withDuration: 0.2, animations: { p.alpha = 0 }, completion: { _ in p.removeFromSuperview() })
        }
    }
}

/// Una pieza: "pestanas" (barra de pestañas), "boton" (círculo con símbolo), "pildora" (botón grande con texto,
/// con tinte) o "barra" (barra de arriba con regresar y título).
@available(iOS 26.0, *)
final class PiezaVidrio: UIView {
    let id: String
    let tipo: String
    var alToque: ((String, Int) -> Void)?
    private let vidrio = UIVisualEffectView(effect: nil)
    private let pila = UIStackView()
    private let burbuja = UIView()
    private var botones: [UIControl] = []
    private var boton: UIButton?
    private let titulo = UILabel()
    private var activa = -1
    private var firma = ""

    init(id: String, tipo: String) {
        self.id = id
        self.tipo = tipo
        super.init(frame: .zero)
        if tipo == "boton" || tipo == "pildora" {
            let b = UIButton(type: .system)
            b.addAction(UIAction { [weak self] _ in
                guard let self = self else { return }
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                self.alToque?(self.id, 0)
            }, for: .touchUpInside)
            addSubview(b)
            boton = b
        } else {
            let efecto = UIGlassEffect(style: .regular)
            efecto.isInteractive = true
            vidrio.effect = efecto
            vidrio.layer.cornerCurve = .continuous
            vidrio.clipsToBounds = true
            addSubview(vidrio)
            burbuja.backgroundColor = UIColor.label.withAlphaComponent(0.12)
            burbuja.layer.cornerCurve = .continuous
            burbuja.isUserInteractionEnabled = false
            vidrio.contentView.addSubview(burbuja)
            pila.axis = .horizontal
            pila.distribution = .fillEqually
            pila.spacing = 2
            vidrio.contentView.addSubview(pila)
            titulo.font = .systemFont(ofSize: 15, weight: .heavy)
            titulo.textColor = .label
            titulo.textAlignment = .center
            vidrio.contentView.addSubview(titulo)
        }
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) no se usa") }

    func actualizar(_ d: JSObject) {
        let x = (d["x"] as? Double) ?? 0, y = (d["y"] as? Double) ?? 0
        let w = (d["w"] as? Double) ?? 0, h = (d["h"] as? Double) ?? 0
        let marco = CGRect(x: x, y: y, width: w, height: h)
        let visible = (d["visible"] as? Bool) ?? true
        if frame != marco { frame = marco }
        switch tipo {
        case "pestanas": pestanas(d)
        case "barra": barra(d)
        default: botonDe(d)
        }
        setNeedsLayout()
        layoutIfNeeded()
        let alfa: CGFloat = visible ? 1 : 0
        if alpha != alfa {
            UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.85, initialSpringVelocity: 0, options: []) {
                self.alpha = alfa
                self.transform = visible ? .identity : CGAffineTransform(translationX: 0, y: self.tipo == "barra" ? -12 : 12)
            }
        }
        isUserInteractionEnabled = visible
    }

    private func botonDe(_ d: JSObject) {
        guard let b = boton else { return }
        var c: UIButton.Configuration = tipo == "pildora" ? .prominentGlass() : .glass()
        if let s = d["simbolo"] as? String { c.image = UIImage(systemName: s, withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .semibold)) }
        if let t = d["texto"] as? String {
            var a = AttributeContainer()
            a.font = UIFont.systemFont(ofSize: 15, weight: .heavy)
            c.attributedTitle = AttributedString(t, attributes: a)
        }
        if let t = d["detalle"] as? String {
            var a = AttributeContainer()
            a.font = UIFont.systemFont(ofSize: 11, weight: .semibold)
            c.attributedSubtitle = AttributedString(t, attributes: a)
            c.titleAlignment = .center
        }
        if let tinte = d["tinte"] as? String, let color = UIColor(hex: tinte) { c.baseBackgroundColor = color; c.baseForegroundColor = .white }
        c.cornerStyle = .capsule
        b.configuration = c
        b.accessibilityLabel = (d["etiqueta"] as? String) ?? (d["texto"] as? String)
        b.frame = bounds
        b.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    private func barra(_ d: JSObject) {
        titulo.text = d["texto"] as? String
        if botones.isEmpty {
            var c = UIButton.Configuration.glass()
            c.image = UIImage(systemName: (d["simbolo"] as? String) ?? "chevron.left", withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .semibold))
            c.cornerStyle = .capsule
            let b = UIButton(configuration: c)
            b.accessibilityLabel = (d["etiqueta"] as? String) ?? "Volver"
            b.addAction(UIAction { [weak self] _ in
                guard let self = self else { return }
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                self.alToque?(self.id, 0)
            }, for: .touchUpInside)
            vidrio.contentView.addSubview(b)
            botones = [b]
            // Tocar la barra (fuera del botón de regresar) sube la pantalla hasta arriba: índice 1.
            let tap = UITapGestureRecognizer(target: self, action: #selector(tocarBarra(_:)))
            tap.cancelsTouchesInView = false
            vidrio.contentView.addGestureRecognizer(tap)
        }
    }

    @objc private func tocarBarra(_ g: UITapGestureRecognizer) {
        if let b = botones.first, b.bounds.insetBy(dx: -6, dy: -6).contains(g.location(in: b)) { return }
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        alToque?(id, 1)
    }

    private func pestanas(_ d: JSObject) {
        let items = (d["items"] as? [JSObject]) ?? []
        let firmaNueva = items.map { "\($0["texto"] ?? "")|\($0["simbolo"] ?? "")" }.joined(separator: ",")
        if firmaNueva != firma {
            firma = firmaNueva
            botones.forEach { $0.removeFromSuperview() }
            botones = items.enumerated().map { (i, item) in
                let b = UIButton(type: .system)
                var c = UIButton.Configuration.plain()
                c.image = UIImage(systemName: (item["simbolo"] as? String) ?? "circle", withConfiguration: UIImage.SymbolConfiguration(pointSize: 19, weight: .semibold))
                c.imagePlacement = .top
                c.imagePadding = 3
                var a = AttributeContainer()
                a.font = UIFont.systemFont(ofSize: 10, weight: .semibold)
                c.attributedTitle = AttributedString((item["texto"] as? String) ?? "", attributes: a)
                b.configuration = c
                b.accessibilityLabel = item["texto"] as? String
                b.addAction(UIAction { [weak self] _ in
                    guard let self = self else { return }
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    self.mover(a: i)
                    self.alToque?(self.id, i)
                }, for: .touchUpInside)
                pila.addArrangedSubview(b)
                return b
            }
        }
        let nueva = (d["activa"] as? Int) ?? -1
        if nueva != activa { mover(a: nueva) }
    }

    private func mover(a i: Int) {
        activa = i
        for (j, b) in botones.enumerated() { (b as? UIButton)?.tintColor = j == i ? .label : .secondaryLabel }
        burbuja.isHidden = i < 0
        UIView.animate(withDuration: 0.5, delay: 0, usingSpringWithDamping: 0.75, initialSpringVelocity: 0, options: []) { self.ubicarBurbuja() }
    }

    private func ubicarBurbuja() {
        let n = max(botones.count, 1)
        let ancho = (pila.bounds.width - CGFloat(n - 1) * 2) / CGFloat(n)
        burbuja.frame = CGRect(x: pila.frame.minX + CGFloat(max(activa, 0)) * (ancho + 2), y: pila.frame.minY, width: ancho, height: pila.bounds.height)
        burbuja.layer.cornerRadius = pila.bounds.height / 2
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard tipo == "pestanas" || tipo == "barra" else { return }
        vidrio.frame = bounds
        vidrio.layer.cornerRadius = bounds.height / 2
        if tipo == "pestanas" {
            pila.frame = bounds.insetBy(dx: 6, dy: 6)
            ubicarBurbuja()
        } else {
            let lado = bounds.height - 12
            botones.first?.frame = CGRect(x: 6, y: 6, width: lado, height: lado)
            titulo.frame = bounds.insetBy(dx: lado + 14, dy: 0)
        }
    }
}

extension UIColor {
    /// "#rrggbb" → color.
    convenience init?(hex: String) {
        var t = hex.trimmingCharacters(in: .whitespaces)
        if t.hasPrefix("#") { t.removeFirst() }
        guard t.count == 6, let v = UInt32(t, radix: 16) else { return nil }
        self.init(red: CGFloat((v >> 16) & 0xff) / 255, green: CGFloat((v >> 8) & 0xff) / 255, blue: CGFloat(v & 0xff) / 255, alpha: 1)
    }
}
