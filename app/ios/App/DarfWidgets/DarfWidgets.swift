import WidgetKit
import SwiftUI
import Security

// Widgets de DARF (fase 6e). La app guarda un resumen en el llavero compartido (DarfNativoPlugin.guardarWidget);
// aquí solo se dibuja. Sin red ni sesión: lo que se ve es lo último que la app supo.
//   - "Mi próxima función": cuenta regresiva, obra, lugar y fecha. Sin boletos, la cartelera.
//   - "Equipo": pendientes y la siguiente función con lugares vendidos (privados: se tapan con el teléfono bloqueado).

struct Instantanea: Codable {
    struct Boleto: Codable { let obra: String; let lugar: String; let lugares: Int; let inicia: String; let venue: String?; let fondo: String?; let acento: String?; let texto: String? }
    struct Cartelera: Codable { let id: String; let obra: String; let venue: String?; let desde: Double; let inicia: String? }
    struct Equipo: Codable { let pendientes: Int; let obra: String?; let vendidos: Int?; let funcion: String? }
    let boleto: Boleto?
    let cartelera: Cartelera?
    let equipo: Equipo?

    static func leer() -> Instantanea? {
        guard let grupo = Bundle.main.object(forInfoDictionaryKey: "DarfLlavero") as? String else { return nil }
        let busqueda: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "darf.widget",
                                       kSecAttrAccount as String: "widget", kSecAttrAccessGroup as String: grupo, kSecReturnData as String: true]
        var resultado: CFTypeRef?
        guard SecItemCopyMatching(busqueda as CFDictionary, &resultado) == errSecSuccess, let datos = resultado as? Data else { return nil }
        return try? JSONDecoder().decode(Instantanea.self, from: datos)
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
    if dias <= 0 { return ("Hoy", texto(d, "h:mm a").lowercased()) }
    if dias == 1 { return ("Mañana", texto(d, "h:mm a").lowercased()) }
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
    func placeholder(in context: Context) -> Entrada { Entrada(date: Date(), datos: nil) }
    func getSnapshot(in context: Context, completion: @escaping (Entrada) -> Void) { completion(Entrada(date: Date(), datos: Instantanea.leer())) }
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
        } else if let c = entrada.datos?.cartelera {
            cartelera(c)
        } else {
            vacio
        }
    }

    @ViewBuilder func boleto(_ b: Instantanea.Boleto, _ d: Date) -> some View {
        let f = faltan(d, desde: entrada.date)
        let tinta = Color(hex: b.texto) ?? .white
        let acento = Color(hex: b.acento) ?? Color(red: 0.98, green: 0.8, blue: 0.3)
        let contenido = VStack(alignment: .leading, spacing: 2) {
            Text("TU BOLETO").font(.system(size: 10, weight: .heavy)).tracking(1.2).foregroundColor(acento)
            Spacer(minLength: 0)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(f.numero).font(.system(size: familia == .systemSmall ? 34 : 40, weight: .black)).minimumScaleFactor(0.6).lineLimit(1)
                Text(f.etiqueta).font(.system(size: 13, weight: .bold)).opacity(0.85)
            }
            Text(b.obra).font(.system(size: 15, weight: .heavy)).lineLimit(1)
            Text(b.lugar).font(.system(size: 12, weight: .semibold)).opacity(0.85).lineLimit(1)
            if familia != .systemSmall {
                Text(texto(d, "EEEE d 'de' MMMM · h:mm a").capitalized + (b.venue.map { " · \($0)" } ?? "")).font(.system(size: 11)).opacity(0.75).lineLimit(1)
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
            if let d = fecha(c.inicia) { Text(texto(d, "d MMM · h:mm a")).font(.system(size: 11)).opacity(0.8) }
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
                    Text(obra + (fecha(e.funcion).map { " · " + texto($0, "d MMM h:mm a") } ?? "")).font(.system(size: 12, weight: .semibold)).lineLimit(1).opacity(0.9)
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

// MARK: - Widgets

struct FuncionWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfFuncion", provider: Proveedor()) { VistaFuncion(entrada: $0) }
            .configurationDisplayName("Mi próxima función")
            .description("Cuánto falta para tu función, tu lugar y la fecha. Sin boletos, la cartelera.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct EquipoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DarfEquipo", provider: Proveedor()) { VistaEquipo(entrada: $0) }
            .configurationDisplayName("Equipo DARF")
            .description("Tus pendientes y la siguiente función. Las ventas se ocultan con el teléfono bloqueado.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct DarfWidgets: WidgetBundle {
    var body: some Widget {
        FuncionWidget()
        EquipoWidget()
    }
}
