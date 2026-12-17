import WidgetKit
import SwiftUI
import Security
import ActivityKit
import AppIntents

// Widgets de DARF (fase 6e). La app guarda un resumen en el llavero compartido (DarfNativoPlugin.guardarWidget);
// aquí solo se dibuja. Sin red ni sesión: lo que se ve es lo último que la app supo.
//   - "Mi próxima función": cuenta regresiva, obra, lugar y fecha. Sin boletos, la cartelera.
//   - "Equipo": Hoy en DARF (funciones, ensayos, pendientes y mi tarea); sin eso, pendientes y lugares vendidos.
//   - Fase 1 (widgets-vistas.ts): lo que sigue, mi siguiente show, próximo llamado, pendientes por sección, semáforo,
//     ocupación, apartados por vencer, mis honorarios y pase de lista o siguiente clase. Cada uno llega ya armado
//     (etiqueta, cifra, renglones, color y liga) y aquí se dibuja con un mismo diseño. El dinero va con privacySensitive.

struct Instantanea: Codable {
    struct Boleto: Codable { let obra: String; let lugar: String; let lugares: Int; let inicia: String; let venue: String?; let zona: String?; let fondo: String?; let acento: String?; let texto: String? }
    struct Cartelera: Codable { let id: String; let obra: String; let venue: String?; let desde: Double; let inicia: String? }
    struct Equipo: Codable { let pendientes: Int; let obra: String?; let vendidos: Int?; let funcion: String? }
    let boleto: Boleto?
    let cartelera: Cartelera?
    let equipo: Equipo?
    let vistas: [String: Vista]?
    /// Obras para elegir en "Ocupación de una obra" (iOS 17+).
    let obras: [ObraRef]?
    struct ObraRef: Codable { let id: String; let nombre: String }

    static func leer() -> Instantanea? {
        guard let grupo = Bundle.main.object(forInfoDictionaryKey: "DarfLlavero") as? String else { return nil }
        let busqueda: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "darf.widget",
                                       kSecAttrAccount as String: "widget", kSecAttrAccessGroup as String: grupo, kSecReturnData as String: true]
        var resultado: CFTypeRef?
        guard SecItemCopyMatching(busqueda as CFDictionary, &resultado) == errSecSuccess, let datos = resultado as? Data else { return nil }
        return try? JSONDecoder().decode(Instantanea.self, from: datos)
    }

    /// Datos de muestra para la galería de widgets (y mientras carga): así se ve cómo queda cada uno antes de ponerlo.
    static var ejemplo: Instantanea {
        let f = ISO8601DateFormatter()
        func en(_ h: Double) -> String { return f.string(from: Date().addingTimeInterval(h * 3600)) }
        func q(_ x: String?) -> String { guard let x = x else { return "null" }; return "\"" + x + "\"" }
        func v(_ et: String, _ num: String?, _ uni: String?, _ tit: String?, _ filas: String, _ extra: String) -> String {
            let cabeza: String = "{\"etiqueta\":" + q(et) + ",\"numero\":" + q(num) + ",\"unidad\":" + q(uni)
            let cuerpo: String = ",\"titulo\":" + q(tit) + ",\"filas\":[" + filas + "],\"liga\":\"/equipo\"" + extra + "}"
            return cabeza + cuerpo
        }
        func fila(_ t: String, _ d: String, _ c: String) -> String { return "{\"t\":" + q(t) + ",\"d\":" + q(d) + ",\"c\":" + q(c) + "}" }
        let vistas: [String] = [
            "\"agenda\":" + v("LO QUE SIGUE", nil, nil, nil, [fila("Ensayo general", "Hoy 18:00", "#7b2fbe"), fila("Función Showman", "Sáb 20:00", "#e5445a"), fila("Junta de producción", "Lun 10:00", "#2f7be5")].joined(separator: ","), ""),
            "\"show\":" + v("MI SIGUIENTE SHOW", "3", "días", "Showman", fila("Teatro IMSS", "Sáb 20:00", "#e5445a"), ""),
            "\"llamado\":" + v("PRÓXIMO LLAMADO", "18:00", "hoy", "Ensayo general · Showman", fila("Qué traer", "Vestuario completo", "#7b2fbe"), ""),
            "\"hoy\":" + v("HOY EN DARF", "3", "pendientes", nil, [fila("Ensayo general", "18:00", "#7b2fbe"), fila("2 solicitudes de elenco", "Showman", "#f2b544"), fila("Mi tarea: subir pistas", "Vence hoy", "#e5445a")].joined(separator: ","), ""),
            "\"pendientes\":" + v("PENDIENTES", "164", "pendientes", nil, [fila("Boletos", "81", "#e5445a"), fila("Elenco", "60", "#f2b544"), fila("Audiciones", "12", "#f2b544"), fila("Producción", "8", "#22c55e"), fila("Honorarios", "3", "#22c55e")].joined(separator: ","), ",\"todas\":true"),
            "\"semaforo\":" + v("SEMÁFORO", nil, nil, "Todo en orden", [fila("Ventas", "72% de la meta", "#22c55e"), fila("Pendientes", "Al día", "#22c55e")].joined(separator: ","), ",\"color\":\"#22c55e\",\"corto\":\"Todo en orden\""),
            "\"ocupacion\":" + v("OCUPACIÓN · SHOWMAN", "48%", nil, nil, "{\"t\":\"sáb 20:00\",\"d\":\"240 + 70/500\",\"a\":0.48,\"b\":0.14}", ",\"numero2\":\"62%\",\"avance\":0.48,\"avance2\":0.14,\"privado\":true"),
            "\"apartados\":" + v("APARTADOS POR VENCER", "4", "vencen esta semana", nil, fila("Ana López", "Vence mañana", "#f2b544"), ""),
            "\"honorarios\":" + v("MIS HONORARIOS", "$4,200", "este año", nil, fila("Por confirmar", "$1,500", "#f2b544"), ",\"privado\":true"),
            "\"asistencia\":" + v("ASISTENCIA · SEMANA", "86%", "esta semana", "2 alumnos con 2 faltas o más", [fila("Clase · mar 15 dic", "12/14", "#22c55e"), fila("Ensayo general · lun 14 dic", "11/14", "#f2b544")].joined(separator: ","), ",\"avance\":0.86,\"color\":\"#22c55e\""),
            "\"clase\":" + v("SIGUIENTE CLASE", "Mar", "17:00", "Teatro musical", fila("Salón 2", "DARF Academy", "#db2777"), ""),
        ]
        let json0: String = "{\"boleto\":{\"obra\":\"Showman\",\"lugar\":\"F12, F13\",\"lugares\":2,\"inicia\":\"\(en(76))\",\"venue\":\"Teatro IMSS\",\"zona\":\"Oro\",\"fondo\":null,\"acento\":null,\"texto\":null},"
        let json1: String = "\"cartelera\":{\"id\":\"showman\",\"obra\":\"Showman\",\"venue\":\"Teatro IMSS\",\"desde\":450,\"inicia\":\"\(en(76))\"},"
        let json2: String = "\"obras\":[{\"id\":\"showman\",\"nombre\":\"Showman\"}],\"equipo\":{\"pendientes\":3,\"obra\":\"Showman\",\"vendidos\":340,\"funcion\":\"\(en(76))\"},\"vistas\":{" + vistas.joined(separator: ",") + "}}"
        let json = json0 + json1 + json2
        return (try? JSONDecoder().decode(Instantanea.self, from: Data(json.utf8))) ?? Instantanea(boleto: nil, cartelera: nil, equipo: nil, vistas: nil, obras: nil)
    }
}

/// Lee un valor sin tronar: si viene null o con otra forma, queda en nil (y no tumba todo lo demás).
struct Suave<T: Decodable>: Decodable {
    let valor: T?
    init(from decoder: Decoder) throws { valor = try? T(from: decoder) }
}

extension Instantanea {
    /// Cada parte se lee por separado: una vista vacía (null) o un campo nuevo no deja a todos los widgets en blanco.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        boleto = (try? c.decodeIfPresent(Suave<Boleto>.self, forKey: .boleto))?.valor
        cartelera = (try? c.decodeIfPresent(Suave<Cartelera>.self, forKey: .cartelera))?.valor
        equipo = (try? c.decodeIfPresent(Suave<Equipo>.self, forKey: .equipo))?.valor
        let vs: [String: Suave<Vista>]? = try? c.decodeIfPresent([String: Suave<Vista>].self, forKey: .vistas)
        vistas = vs?.compactMapValues { $0.valor }
        obras = ((try? c.decodeIfPresent([Suave<ObraRef>].self, forKey: .obras)) ?? nil)?.compactMap { $0.valor }
    }
}

// MARK: - Fechas y colores

let MX = TimeZone(identifier: "America/Mexico_City")!

func fecha(_ iso: String?) -> Date? {
    guard let iso = iso else { return nil }
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let d = f.date(from: iso) { return d }
    f.formatOptions = [.withInternetDateTime]
    return f.date(from: iso)
}

func texto(_ d: Date, _ formato: String) -> String {
    let f = DateFormatter()
    f.locale = Locale(identifier: "es_MX")
    f.timeZone = MX
    f.dateFormat = formato
    return f.string(from: d)
}

/// "Hoy", "Mañana" o los días que faltan (en el calendario de México).
func faltan(_ d: Date, desde ahora: Date) -> (numero: String, etiqueta: String) {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = MX
    let dias = cal.dateComponents([.day], from: cal.startOfDay(for: ahora), to: cal.startOfDay(for: d)).day ?? 0
    if dias <= 0 { return ("Hoy", texto(d, "HH:mm")) }
    if dias == 1 { return ("Mañana", texto(d, "HH:mm")) }
    return ("\(dias)", "días")
}

extension Color {
    init?(hex: String?) {
        guard var h = hex?.trimmingCharacters(in: .whitespaces), h.hasPrefix("#") else { return nil }
        h.removeFirst()
        guard h.count == 6, let v = UInt64(h, radix: 16) else { return nil }
        self.init(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
}

let FONDO = Color(red: 0.043, green: 0.043, blue: 0.043)
let DEGRADADO = LinearGradient(colors: [Color(red: 0.204, green: 0.059, blue: 0.922), Color(red: 0.824, green: 0.004, blue: 0.133)], startPoint: .topLeading, endPoint: .bottomTrailing)

// MARK: - Línea de tiempo

struct Entrada: TimelineEntry {
    let date: Date
    let datos: Instantanea?
}

struct Proveedor: TimelineProvider {
    func placeholder(in context: Context) -> Entrada { Entrada(date: Date(), datos: .ejemplo) }
    // En la galería se ve con datos de muestra; ya puesto, con los tuyos.
    func getSnapshot(in context: Context, completion: @escaping (Entrada) -> Void) {
        completion(Entrada(date: Date(), datos: context.isPreview ? .ejemplo : Instantanea.leer()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entrada>) -> Void) {
        // Una entrada ahora y otra a medianoche (para que la cuenta regresiva cambie de día sin abrir la app).
        let ahora = Date()
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = MX
        let manana = cal.startOfDay(for: cal.date(byAdding: .day, value: 1, to: ahora)!)
        let datos = Instantanea.leer()
        completion(Timeline(entries: [Entrada(date: ahora, datos: datos), Entrada(date: manana, datos: datos)], policy: .after(manana.addingTimeInterval(60))))
    }
}

// MARK: - Mi próxima función

struct VistaFuncion: View {
    @Environment(\.widgetFamily) var familia
    let entrada: Entrada

    var body: some View {
        if let b = entrada.datos?.boleto, let d = fecha(b.inicia) {
            boleto(b, d)
        } else if esBloqueo(familia) {
            marco(Text(entrada.datos?.cartelera?.obra ?? "DARF").font(.system(size: 13, weight: .heavy)), fondo: AnyView(Color.clear), liga: "com.darfproductions.app://ir/obras")
        } else if let c = entrada.datos?.cartelera {
            cartelera(c)
        } else {
            vacio
        }
    }

    @ViewBuilder func boleto(_ b: Instantanea.Boleto, _ d: Date) -> some View {
        if esBloqueo(familia) {
            bloqueoBoleto(b, d)
        } else {
            tarjetaBoleto(b, d)
        }
    }

    /// Pantalla de bloqueo: círculo con los días; rectángulo con obra, fecha y lugar. El QR nunca va aquí.
    @ViewBuilder func bloqueoBoleto(_ b: Instantanea.Boleto, _ d: Date) -> some View {
        if #available(iOSApplicationExtension 16.0, *) {
            if familia == .accessoryCircular {
                circuloBoleto(d)
            } else if familia == .accessoryInline {
                lineaBoleto(b, d)
            } else {
                rectanguloBoleto(b, d)
            }
        } else {
            rectanguloBoleto(b, d)
        }
    }

    /// Lo que va en el círculo: la cifra grande y su unidad.
    func partesCirculo(_ d: Date) -> (cifra: String, unidad: String, tamano: CGFloat) {
        let f = faltan(d, desde: entrada.date)
        if f.numero == "Hoy" { return ("Hoy", texto(d, "HH:mm"), 15) }
        if f.numero == "Mañana" { return ("1", "día", 20) }
        return (f.numero, "días", 20)
    }

    @available(iOSApplicationExtension 16.0, *)
    @ViewBuilder func circuloBoleto(_ d: Date) -> some View {
        let p = partesCirculo(d)
        let contenido = ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 0) {
                Text(p.cifra).font(.system(size: p.tamano, weight: .black)).minimumScaleFactor(0.5).widgetAccentable()
                Text(p.unidad).font(.system(size: 9, weight: .semibold))
            }
        }
        marco(contenido, fondo: AnyView(Color.clear), liga: "com.darfproductions.app://ir/boletos")
    }

    @ViewBuilder func lineaBoleto(_ b: Instantanea.Boleto, _ d: Date) -> some View {
        let f = faltan(d, desde: entrada.date)
        let cuando: String = f.numero == "Hoy" ? "hoy " + texto(d, "HH:mm") : (f.numero == "Mañana" ? "mañana" : "en " + f.numero + " días")
        let linea: String = b.obra + " · " + cuando
        marco(Text(linea), fondo: AnyView(Color.clear), liga: "com.darfproductions.app://ir/boletos")
    }

    func lugarZona(_ b: Instantanea.Boleto, conZona: Bool) -> String {
        guard conZona, let z = b.zona, !z.isEmpty else { return b.lugar }
        return b.lugar + " · " + z
    }

    @ViewBuilder func rectanguloBoleto(_ b: Instantanea.Boleto, _ d: Date) -> some View {
        marco(VStack(alignment: .leading, spacing: 1) {
            Text(b.obra).font(.system(size: 14, weight: .heavy)).lineLimit(1).widgetAccentableSi()
            Text(texto(d, "EEE d MMM · HH:mm").capitalized).font(.system(size: 12, weight: .semibold)).lineLimit(1)
            Text(lugarZona(b, conZona: true)).font(.system(size: 12)).lineLimit(1)
        }.frame(maxWidth: .infinity, alignment: .leading), fondo: AnyView(Color.clear), liga: "com.darfproductions.app://ir/boletos")
    }

    @ViewBuilder func tarjetaBoleto(_ b: Instantanea.Boleto, _ d: Date) -> some View {
        let f = faltan(d, desde: entrada.date)
        let esHoy = f.numero == "Hoy" && d > entrada.date
        let tinta = Color(hex: b.texto) ?? .white
        let acento = Color(hex: b.acento) ?? Color(red: 0.98, green: 0.8, blue: 0.3)
        let contenido = VStack(alignment: .leading, spacing: 2) {
            Text("TU BOLETO").font(.system(size: 10, weight: .heavy)).tracking(1.2).foregroundColor(acento)
            Spacer(minLength: 0)
            if esHoy {
                // El día de la función: horas y minutos que corren solos, sin abrir la app.
                Text(d, style: .timer).font(.system(size: familia == .systemSmall ? 28 : 34, weight: .black)).monospacedDigit().minimumScaleFactor(0.5).lineLimit(1).widgetAccentableSi()
                Text("para tu función · \(texto(d, "HH:mm"))").font(.system(size: 11, weight: .bold)).opacity(0.85).lineLimit(1)
            } else {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(f.numero).font(.system(size: familia == .systemSmall ? 34 : 40, weight: .black)).minimumScaleFactor(0.6).lineLimit(1).widgetAccentableSi()
                    Text(f.etiqueta).font(.system(size: 13, weight: .bold)).opacity(0.85)
                }
            }
            Text(b.obra).font(.system(size: 15, weight: .heavy)).lineLimit(1)
            Text(lugarZona(b, conZona: familia != .systemSmall)).font(.system(size: 12, weight: .semibold)).opacity(0.85).lineLimit(1)
            if familia != .systemSmall {
                Text(texto(d, "EEEE d 'de' MMMM · HH:mm").capitalized + (b.venue.map { " · \($0)" } ?? "")).font(.system(size: 11)).opacity(0.75).lineLimit(1)
            }
        }
        .foregroundColor(tinta)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        marco(contenido, fondo: AnyView((Color(hex: b.fondo) ?? FONDO)), liga: "com.darfproductions.app://ir/boletos")
    }

    @ViewBuilder func cartelera(_ c: Instantanea.Cartelera) -> some View {
        let contenido = VStack(alignment: .leading, spacing: 2) {
            Text("CARTELERA DARF").font(.system(size: 10, weight: .heavy)).tracking(1.2).opacity(0.85)
            Spacer(minLength: 0)
            Text(c.obra).font(.system(size: 20, weight: .black)).lineLimit(2).minimumScaleFactor(0.7)
            if let v = c.venue { Text(v).font(.system(size: 12, weight: .semibold)).opacity(0.85).lineLimit(1) }
            if let d = fecha(c.inicia) { Text(texto(d, "d MMM · HH:mm")).font(.system(size: 11)).opacity(0.8) }
            if c.desde > 0 { Text("Desde $\(Int(c.desde))").font(.system(size: 13, weight: .heavy)) }
        }
        .foregroundColor(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        marco(contenido, fondo: AnyView(DEGRADADO), liga: "com.darfproductions.app://ir/obras/\(c.id)")
    }

    var vacio: some View {
        marco(VStack(alignment: .leading) {
            Text("DARF").font(.system(size: 22, weight: .black))
            Spacer()
            Text("Abre la app para ver tu próxima función.").font(.system(size: 12, weight: .semibold))
        }.foregroundColor(.white).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading), fondo: AnyView(DEGRADADO), liga: "com.darfproductions.app://ir/")
    }
}

// MARK: - Equipo

struct VistaEquipo: View {
    @Environment(\.widgetFamily) var familia
    let entrada: Entrada

    var body: some View {
        if let hoy = entrada.datos?.vistas?["hoy"] {
            VistaGenerica(vista: hoy, vacio: "", fondo: AnyView(FONDO))
        } else {
            anterior
        }
    }

    @ViewBuilder var anterior: some View {
        let e = entrada.datos?.equipo
        let contenido = VStack(alignment: .leading, spacing: 2) {
            Text("EQUIPO DARF").font(.system(size: 10, weight: .heavy)).tracking(1.2).opacity(0.8)
            Spacer(minLength: 0)
            if let e = e {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text("\(e.pendientes)").font(.system(size: 36, weight: .black))
                    Text(e.pendientes == 1 ? "pendiente" : "pendientes").font(.system(size: 13, weight: .bold)).opacity(0.85)
                }
                if let obra = e.obra {
                    Text(obra + (fecha(e.funcion).map { " · " + texto($0, "d MMM HH:mm") } ?? "")).font(.system(size: 12, weight: .semibold)).lineLimit(1).opacity(0.9)
                    if let v = e.vendidos { privado(Text("\(v) lugares vendidos").font(.system(size: 12, weight: .heavy))) }
                }
            } else {
                Text("Abre la pestaña Equipo para ver tus pendientes.").font(.system(size: 12, weight: .semibold))
            }
        }
        .foregroundColor(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        marco(contenido, fondo: AnyView(FONDO), liga: "com.darfproductions.app://ir/equipo")
    }

    @ViewBuilder func privado<V: View>(_ v: V) -> some View {
        if #available(iOS 15.0, *) { v.privacySensitive() } else { v }
    }
}

// MARK: - Marco común (iOS 17 pide el fondo con containerBackground)

@ViewBuilder func marco<V: View>(_ contenido: V, fondo: AnyView, liga: String) -> some View {
    if #available(iOSApplicationExtension 17.0, *) {
        contenido.containerBackground(for: .widget) { fondo }.widgetURL(URL(string: liga))
    } else {
        contenido.padding(16).background(fondo).widgetURL(URL(string: liga))
    }
}

// MARK: - Vistas armadas por la app (fase 1)

struct Vista: Codable {
    struct Fila: Codable { let t: String; let d: String?; let c: String?; let p: Bool?; let l: String?; let a: Double?; let b: Double? }
    let etiqueta: String
    let numero: String?
    let unidad: String?
    let titulo: String?
    let filas: [Fila]
    let avance: Double?
    let avance2: Double?
    let numero2: String?
    let todas: Bool?
    let privado: Bool?
    let cuenta: String?
    let color: String?
    let corto: String?
    let liga: String
}

func esBloqueo(_ f: WidgetFamily) -> Bool {
    if #available(iOSApplicationExtension 16.0, *) {
        return f == .accessoryCircular || f == .accessoryRectangular || f == .accessoryInline
    }
    return false
}

func ligaApp(_ ruta: String) -> String {
    "com.darfproductions.app://ir/" + (ruta.hasPrefix("/") ? String(ruta.dropFirst()) : ruta)
}

extension View {
    /// La cifra principal toma el color de acento en el modo tintado o transparente (iOS 18 y Liquid Glass).
    @ViewBuilder func widgetAccentableSi() -> some View {
        if #available(iOSApplicationExtension 16.0, *) { self.widgetAccentable() } else { self }
    }
    @ViewBuilder func privadoSi(_ si: Bool) -> some View {
        if si { self.privacySensitive() } else { self }
    }
}

let VERDE_BARRA = Color(red: 0.133, green: 0.773, blue: 0.369)
let AMARILLO_BARRA = Color(red: 0.949, green: 0.710, blue: 0.267)

/// Barra de ocupación como en el panel: pagados en verde y, a continuación, reservados en amarillo.
struct BarraDoble: View {
    let verde: Double
    let amarillo: Double
    let alto: CGFloat
    var body: some View {
        GeometryReader { g in
            let v = max(0, min(1, verde))
            let a = max(0, min(1 - v, amarillo))
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.18))
                HStack(spacing: 0) {
                    Rectangle().fill(VERDE_BARRA).frame(width: g.size.width * CGFloat(v))
                    Rectangle().fill(AMARILLO_BARRA).frame(width: g.size.width * CGFloat(a))
                }
                .clipShape(Capsule())
            }
        }
        .frame(height: alto)
    }
}

/// Un mismo diseño para todos los widgets nuevos: etiqueta, cifra grande, título y renglones con punto de color.
struct VistaGenerica: View {
    @Environment(\.widgetFamily) var familia
    let vista: Vista?
    let vacio: String
    let fondo: AnyView

    var body: some View {
        if let v = vista {
            if esBloqueo(familia) { bloqueo(v) } else { tarjeta(v) }
        } else if esBloqueo(familia) {
            marco(Text("DARF").font(.system(size: 12, weight: .heavy)), fondo: AnyView(Color.clear), liga: ligaApp("/"))
        } else {
            marco(VStack(alignment: .leading, spacing: 4) {
                Text("DARF").font(.system(size: 20, weight: .black))
                Spacer(minLength: 0)
                Text(vacio).font(.system(size: 12, weight: .semibold)).opacity(0.9)
            }.foregroundColor(.white).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading), fondo: fondo, liga: ligaApp("/"))
        }
    }

    var maxFilas: Int {
        switch familia {
        case .systemSmall where vista?.todas == true: return 10
        case .systemMedium where vista?.todas == true: return 10
        case .systemLarge where vista?.todas == true: return 16
        case .systemSmall: return 2
        case .systemLarge: return 7
        default: return 3
        }
    }

    @ViewBuilder func cifra(_ v: Vista) -> some View {
        if let c = fecha(v.cuenta), c > Date() {
            Text(c, style: .timer).font(.system(size: familia == .systemSmall ? 28 : 32, weight: .black)).monospacedDigit().minimumScaleFactor(0.5).lineLimit(1).widgetAccentableSi()
        } else if let n = v.numero, let n2 = v.numero2 {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(n).font(.system(size: familia == .systemSmall ? 30 : 34, weight: .black)).foregroundColor(VERDE_BARRA).minimumScaleFactor(0.5).lineLimit(1).widgetAccentableSi().privadoSi(v.privado == true)
                Text(n2).font(.system(size: familia == .systemSmall ? 17 : 19, weight: .heavy)).foregroundColor(AMARILLO_BARRA).lineLimit(1).privadoSi(v.privado == true)
                if familia != .systemSmall { Text("pagados · con reservados").font(.system(size: 11, weight: .semibold)).opacity(0.7).lineLimit(1) }
            }
        } else if let n = v.numero {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(n).font(.system(size: v.todas == true ? (familia == .systemSmall ? 26 : 30) : (familia == .systemSmall ? 30 : 34), weight: .black)).minimumScaleFactor(0.5).lineLimit(1).widgetAccentableSi().privadoSi(v.privado == true)
                if let u = v.unidad { Text(u).font(.system(size: 12, weight: .bold)).opacity(0.85).lineLimit(1) }
            }
        }
    }

    @ViewBuilder func renglon(_ f: Vista.Fila, compacto: Bool = false) -> some View {
        let fila = VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: compacto ? 4 : 6) {
                if let c = Color(hex: f.c) { Circle().fill(c).frame(width: compacto ? 6 : 7, height: compacto ? 6 : 7) }
                Text(f.t).font(.system(size: compacto ? 11 : 12, weight: .semibold)).lineLimit(1).privadoSi(f.p == true && f.d == nil)
                Spacer(minLength: 4)
                if let d = f.d { Text(d).font(.system(size: compacto ? 11 : 11, weight: compacto ? .bold : .regular)).opacity(0.75).lineLimit(1).privadoSi(f.p == true) }
            }
            if f.a != nil || f.b != nil { BarraDoble(verde: f.a ?? 0, amarillo: f.b ?? 0, alto: 3).privadoSi(f.p == true) }
        }
        if familia != .systemSmall, let l = f.l, let url = URL(string: ligaApp(l)) {
            Link(destination: url) { fila }
        } else {
            fila
        }
    }

    /// Pendientes: todas las secciones. La cifra sube arriba y los renglones se acomodan en una o dos columnas.
    @ViewBuilder func tarjetaTodas(_ v: Vista) -> some View {
        let filas = Array(v.filas.prefix(maxFilas))
        let dos = familia != .systemLarge && filas.count > (familia == .systemSmall ? 5 : 4)
        let contenido = VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                if let c = Color(hex: v.color) { Circle().fill(c).frame(width: 10, height: 10) }
                Text(v.etiqueta).font(.system(size: 10, weight: .heavy)).tracking(1.1).opacity(0.85).lineLimit(1)
            }
            cifra(v)
            if dos {
                let mitad = (filas.count + 1) / 2
                HStack(alignment: .top, spacing: 10) {
                    VStack(alignment: .leading, spacing: 1) { ForEach(Array(filas.prefix(mitad).enumerated()), id: \.offset) { _, f in renglon(f, compacto: true) } }
                    VStack(alignment: .leading, spacing: 1) { ForEach(Array(filas.dropFirst(mitad).enumerated()), id: \.offset) { _, f in renglon(f, compacto: true) } }
                }
            } else {
                ForEach(Array(filas.enumerated()), id: \.offset) { _, f in renglon(f, compacto: true) }
            }
            Spacer(minLength: 0)
        }
        .foregroundColor(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        marco(contenido, fondo: fondo, liga: ligaApp(v.liga))
    }

    @ViewBuilder func tarjeta(_ v: Vista) -> some View {
        if v.todas == true { tarjetaTodas(v) } else { tarjetaNormal(v) }
    }

    @ViewBuilder func tarjetaNormal(_ v: Vista) -> some View {
        let contenido = VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                if let c = Color(hex: v.color) { Circle().fill(c).frame(width: 10, height: 10) }
                Text(v.etiqueta).font(.system(size: 10, weight: .heavy)).tracking(1.1).opacity(0.85).lineLimit(1)
            }
            Spacer(minLength: 0)
            if familia == .systemSmall, v.numero == nil, v.cuenta == nil, let c = Color(hex: v.color) {
                Circle().fill(c).frame(width: 34, height: 34).widgetAccentableSi()
            }
            cifra(v)
            if let a = v.avance, let b = v.avance2 {
                BarraDoble(verde: a, amarillo: b, alto: 6).privadoSi(v.privado == true).padding(.vertical, 2)
            } else if let a = v.avance {
                ProgressView(value: max(0, min(1, a))).tint(Color(hex: v.color) ?? Color(red: 0.13, green: 0.77, blue: 0.37)).privadoSi(v.privado == true)
            }
            if let t = v.titulo { Text(t).font(.system(size: 14, weight: .heavy)).lineLimit(familia == .systemSmall ? 2 : 1).minimumScaleFactor(0.8) }
            ForEach(Array(v.filas.prefix(maxFilas).enumerated()), id: \.offset) { _, f in renglon(f) }
        }
        .foregroundColor(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        marco(contenido, fondo: fondo, liga: ligaApp(v.liga))
    }

    @ViewBuilder func bloqueo(_ v: Vista) -> some View {
        if #available(iOSApplicationExtension 16.0, *) {
            if familia == .accessoryCircular {
                circulo(v)
            } else if familia == .accessoryInline {
                marco(Text(v.corto ?? v.etiqueta), fondo: AnyView(Color.clear), liga: ligaApp(v.liga))
            } else {
                rectangulo(v)
            }
        } else {
            rectangulo(v)
        }
    }

    @available(iOSApplicationExtension 16.0, *)
    @ViewBuilder func circulo(_ v: Vista) -> some View {
        if let a = v.avance {
            marco(Gauge(value: max(0, min(1, a))) {
                Text("")
            } currentValueLabel: {
                Text(v.numero ?? "").font(.system(size: 12, weight: .heavy)).minimumScaleFactor(0.5)
            }.gaugeStyle(.accessoryCircularCapacity).widgetAccentable().privadoSi(v.privado == true), fondo: AnyView(Color.clear), liga: ligaApp(v.liga))
        } else {
            marco(ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Text(v.numero ?? "·").font(.system(size: 17, weight: .black)).minimumScaleFactor(0.5).widgetAccentable().privadoSi(v.privado == true)
                    if let u = v.unidad { Text(u).font(.system(size: 9, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.6) }
                }.padding(4)
            }, fondo: AnyView(Color.clear), liga: ligaApp(v.liga))
        }
    }

    @ViewBuilder func rectangulo(_ v: Vista) -> some View {
        marco(VStack(alignment: .leading, spacing: 1) {
            Text(v.etiqueta).font(.system(size: 10, weight: .heavy)).lineLimit(1).opacity(0.8)
            if let t = v.titulo {
                Text(t).font(.system(size: 14, weight: .heavy)).lineLimit(1).widgetAccentableSi()
                if let n = v.numero { Text([n, v.unidad ?? ""].joined(separator: " ")).font(.system(size: 12, weight: .semibold)).lineLimit(1).privadoSi(v.privado == true) }
            } else if let f = v.filas.first {
                Text(f.t).font(.system(size: 13, weight: .heavy)).lineLimit(1).widgetAccentableSi().privadoSi(f.p == true)
                if let d = f.d { Text(d).font(.system(size: 12)).lineLimit(1).privadoSi(f.p == true) }
            }
        }.frame(maxWidth: .infinity, alignment: .leading), fondo: AnyView(Color.clear), liga: ligaApp(v.liga))
    }
}

// MARK: - Widgets

/// Tamaños: los de inicio siempre; los de la pantalla de bloqueo desde iOS 16.
func tamanos(_ inicio: [WidgetFamily], circulo: Bool = false, rectangulo: Bool = false, linea: Bool = false) -> [WidgetFamily] {
    var f = inicio
    if #available(iOSApplicationExtension 16.0, *) {
        if circulo { f.append(.accessoryCircular) }
        if rectangulo { f.append(.accessoryRectangular) }
        if linea { f.append(.accessoryInline) }
    }
    return f
}

struct FuncionWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfFuncion", provider: Proveedor()) { VistaFuncion(entrada: $0) }
            .configurationDisplayName("Mi próxima función")
            .description("Cuánto falta para tu función, tu lugar y la fecha. Sin boletos, la cartelera.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium], circulo: true, rectangulo: true, linea: true))
    }
}

struct EquipoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfEquipo", provider: Proveedor()) { VistaEquipo(entrada: $0) }
            .configurationDisplayName("Hoy en DARF")
            .description("Funciones y ensayos de hoy, tus pendientes y tu siguiente tarea.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

/// Un widget nuevo de la fase 1: misma línea de tiempo, su vista y su descripción.
struct VistaWidget: View {
    let entrada: Entrada
    let clave: String
    let vacio: String
    let fondo: AnyView
    var body: some View { VistaGenerica(vista: entrada.datos?.vistas?[clave], vacio: vacio, fondo: fondo) }
}

struct AgendaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfAgenda", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "agenda", vacio: "Abre la app para ver lo que sigue en tu calendario.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Lo que sigue")
            .description("Tus ensayos, funciones, juntas y montajes de los próximos días.")
            .supportedFamilies(tamanos([.systemMedium, .systemLarge], rectangulo: true, linea: true))
    }
}

struct ShowWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfShow", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "show", vacio: "Aquí verás cuánto falta para tu siguiente show.", fondo: AnyView(DEGRADADO)) }
            .configurationDisplayName("Mi siguiente show")
            .description("Cuánto falta para la siguiente función de tu obra y, ese día, tu llamado.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium], circulo: true, rectangulo: true, linea: true))
    }
}

struct LlamadoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfLlamado", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "llamado", vacio: "Aquí verás tu próximo ensayo o llamado.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Próximo llamado")
            .description("Tu siguiente ensayo o llamado: hora, lugar, qué traer y si ya confirmaste.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium], rectangulo: true, linea: true))
    }
}

struct PendientesWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfPendientes", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "pendientes", vacio: "Para el equipo de DARF: tus pendientes del panel.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Pendientes por sección")
            .description("Lo que falta por hacer, agrupado por sección del panel.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium, .systemLarge], circulo: true))
    }
}

struct SemaforoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfSemaforo", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "semaforo", vacio: "Para producción y dirección: cómo va cada obra.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Semáforo del show")
            .description("Rojo, amarillo o verde por obra, según sus pendientes y la venta contra la meta.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium, .systemLarge], linea: true))
    }
}

struct OcupacionWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfOcupacion", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "ocupacion", vacio: "Para quien ve ventas: la ocupación de la sala.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Ocupación de la sala")
            .description("Lugares ocupados de las siguientes funciones. Se ocultan con el teléfono bloqueado.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium], circulo: true))
    }
}

struct ApartadosWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfApartados", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "apartados", vacio: "Para quien opera ventas: apartados por vencer.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Apartados por vencer")
            .description("Cuántos apartados vencen esta semana, cuántos ya vencieron y cuánto suman.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct HonorariosWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfHonorarios", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "honorarios", vacio: "Aquí verás tus honorarios cuando tengas pagos.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Mis honorarios")
            .description("Tu último pago y los que faltan por confirmar. Los montos se ocultan con el teléfono bloqueado.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct AsistenciaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfAsistencia", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "asistencia", vacio: "Para maestros y encargados: la asistencia de tu grupo esta semana.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Asistencia del grupo")
            .description("Cómo va la asistencia esta semana y quién lleva 2 faltas o más.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium, .systemLarge], circulo: true, rectangulo: true, linea: true))
    }
}

struct ClaseWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfClase", provider: Proveedor()) { VistaWidget(entrada: $0, clave: "clase", vacio: "Para maestros y encargados: tu pase de lista o tu siguiente clase.", fondo: AnyView(FONDO)) }
            .configurationDisplayName("Pase de lista")
            .description("Hoy, cuántos llegaron a tu ensayo o clase; si no hay, tu siguiente clase.")
            .supportedFamilies(tamanos([.systemSmall, .systemMedium], circulo: true, rectangulo: true))
    }
}

// MARK: - Ocupación de una obra (iOS 17): tú eliges la obra al editar el widget.

@available(iOS 17.0, *)
struct ObraWidgetEntidad: AppEntity {
    let id: String
    let nombre: String
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Obra"
    static var defaultQuery = ObrasConsulta()
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(nombre)") }
}

@available(iOS 17.0, *)
struct ObrasConsulta: EntityQuery {
    func todas() -> [ObraWidgetEntidad] {
        let obras: [Instantanea.ObraRef] = Instantanea.leer()?.obras ?? []
        return obras.map { ObraWidgetEntidad(id: $0.id, nombre: $0.nombre) }
    }
    func entities(for identifiers: [String]) async throws -> [ObraWidgetEntidad] { todas().filter { identifiers.contains($0.id) } }
    func suggestedEntities() async throws -> [ObraWidgetEntidad] { todas() }
}

@available(iOS 17.0, *)
struct ElegirObra: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Elegir obra"
    static var description = IntentDescription("La obra que quieres ver en el widget.")
    @Parameter(title: "Obra") var obra: ObraWidgetEntidad?
}

struct EntradaObra: TimelineEntry {
    let date: Date
    let datos: Instantanea?
    let obra: String?
    /// La vista de la obra elegida; sin elegir (o si ya no está), la de la función más próxima.
    var clave: String {
        if let o = obra, datos?.vistas?["ocupacion:" + o] != nil { return "ocupacion:" + o }
        return "ocupacion"
    }
}

@available(iOS 17.0, *)
struct ProveedorObra: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> EntradaObra { EntradaObra(date: Date(), datos: .ejemplo, obra: nil) }
    func snapshot(for configuration: ElegirObra, in context: Context) async -> EntradaObra {
        EntradaObra(date: Date(), datos: context.isPreview ? .ejemplo : Instantanea.leer(), obra: configuration.obra?.id)
    }
    func timeline(for configuration: ElegirObra, in context: Context) async -> Timeline<EntradaObra> {
        let e = EntradaObra(date: Date(), datos: Instantanea.leer(), obra: configuration.obra?.id)
        return Timeline(entries: [e], policy: .after(Date().addingTimeInterval(3600)))
    }
}

@available(iOS 17.0, *)
struct OcupacionObraWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "DarfOcupacionObra", intent: ElegirObra.self, provider: ProveedorObra()) { e in
            VistaWidget(entrada: Entrada(date: e.date, datos: e.datos), clave: e.clave, vacio: "Para quien ve ventas: elige una obra al editar el widget.", fondo: AnyView(FONDO))
        }
        .configurationDisplayName("Ocupación de una obra")
        .description("Tú eliges la obra (mantén presionado el widget y toca Editar). Se oculta con el teléfono bloqueado.")
        .supportedFamilies(tamanos([.systemSmall, .systemMedium], circulo: true))
    }
}

// MARK: - Modo puerta en vivo (pantalla de bloqueo e isla dinámica)

/// Igual que en DarfNativoPlugin.swift (mismo nombre y campos): así la app y el widget hablan de la misma actividad.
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

@available(iOS 16.1, *)
struct PuertaCuenta: View {
    let funcion: Date
    var body: some View {
        if Date() < funcion {
            Text(timerInterval: Date()...funcion, countsDown: true).monospacedDigit()
        } else {
            Text("En función")
        }
    }
}

@available(iOS 16.1, *)
struct PuertaBloqueo: View {
    let obra: String
    let funcion: Date
    let estado: PuertaAtributos.ContentState
    var body: some View {
        let total: Double = Double(max(estado.vendidos, 1))
        let pct: Int = estado.vendidos > 0 ? Int((Double(estado.entraron) / Double(estado.vendidos) * 100).rounded()) : 0
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("PUERTA · " + obra.uppercased()).font(.system(size: 11, weight: .heavy)).foregroundColor(.white.opacity(0.7)).lineLimit(1)
                Spacer()
                PuertaCuenta(funcion: funcion).font(.system(size: 12, weight: .bold)).foregroundColor(.white.opacity(0.8))
            }
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text("\(estado.entraron)").font(.system(size: 34, weight: .black)).foregroundColor(.white)
                Text("de \(estado.vendidos) entraron").font(.system(size: 14, weight: .semibold)).foregroundColor(.white.opacity(0.75))
                Spacer()
                Text("\(pct)%").font(.system(size: 18, weight: .heavy)).foregroundColor(Color(red: 0.133, green: 0.773, blue: 0.369))
            }
            ProgressView(value: Double(min(estado.entraron, estado.vendidos)), total: total).tint(Color(red: 0.133, green: 0.773, blue: 0.369))
        }
        .padding(16)
    }
}

@available(iOS 16.1, *)
struct PuertaActividad: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: PuertaAtributos.self) { ctx in
            PuertaBloqueo(obra: ctx.attributes.obra, funcion: ctx.attributes.funcion, estado: ctx.state)
                .activityBackgroundTint(Color(red: 0.07, green: 0.05, blue: 0.1))
                .activitySystemActionForegroundColor(.white)
                .widgetURL(URL(string: ligaApp(ctx.attributes.liga)))
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(ctx.attributes.obra).font(.system(size: 14, weight: .bold)).lineLimit(1)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    PuertaCuenta(funcion: ctx.attributes.funcion).font(.system(size: 14, weight: .bold))
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("\(ctx.state.entraron) de \(ctx.state.vendidos) entraron").font(.system(size: 15, weight: .heavy))
                        ProgressView(value: Double(min(ctx.state.entraron, ctx.state.vendidos)), total: Double(max(ctx.state.vendidos, 1)))
                            .tint(Color(red: 0.133, green: 0.773, blue: 0.369))
                    }
                }
            } compactLeading: {
                Image(systemName: "ticket.fill").foregroundColor(Color(red: 0.133, green: 0.773, blue: 0.369))
            } compactTrailing: {
                Text("\(ctx.state.entraron)/\(ctx.state.vendidos)").font(.system(size: 13, weight: .bold)).monospacedDigit()
            } minimal: {
                Text("\(ctx.state.entraron)").font(.system(size: 12, weight: .bold))
            }
            .widgetURL(URL(string: ligaApp(ctx.attributes.liga)))
        }
    }
}

// WidgetBundle acepta pocos widgets por bloque: se agrupan en dos.
struct WidgetsPublico: WidgetBundle {
    var body: some Widget {
        FuncionWidget()
        AgendaWidget()
        ShowWidget()
        LlamadoWidget()
        HonorariosWidget()
    }
}

struct WidgetsEquipo: WidgetBundle {
    var body: some Widget {
        EquipoWidget()
        PendientesWidget()
        SemaforoWidget()
        OcupacionWidget()
        ApartadosWidget()
        ClaseWidget()
        AsistenciaWidget()
    }
}

/// Los que piden un iOS más nuevo: modo puerta en vivo (16.1) y elegir obra (17).
struct WidgetsNuevos: WidgetBundle {
    var body: some Widget {
                if #available(iOS 16.1, *) { PuertaActividad() }
                if #available(iOS 17.0, *) { OcupacionObraWidget() }
    }
}

@main
struct DarfWidgets: WidgetBundle {
    var body: some Widget {
        WidgetsPublico().body
        WidgetsEquipo().body
        WidgetsNuevos().body
    }
}
