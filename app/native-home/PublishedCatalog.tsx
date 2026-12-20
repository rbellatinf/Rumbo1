"use client";

import { Clock3, Search, MapPin } from "lucide-react";
import { useState } from "react";
import type { readCatalog } from "../../lib/hostinger-catalog";
import PackageImageCarousel from "../components/PackageImageCarousel";
import styles from "./PublishedCatalog.module.css";

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export default function PublishedCatalog({ catalog }: { catalog: Awaited<ReturnType<typeof readCatalog>> }) {
  const [query, setQuery] = useState("");
  const terms = normalize(query).split(/\s+/);
  const results = catalog.packages.filter(p => {
    const text = normalize([p.destination, p.city, p.country, p.duration, p.tag, p.summary].join(" "));
    return terms.every(word => text.includes(word));
  });
  const cities = Array.from(new Set(catalog.packages.map(p => p.city)));

  if (catalog.mode === "unavailable") return <main className="offers-section">
    <h1>Rumbo</h1><p role="alert">{catalog.message}</p><button type="button" onClick={() => window.location.reload()}>Volver a cargar</button>
  </main>;

  return <main>
    <section className={`hero ${styles.hero}`}>
      <div className="hero-overlay" />
      <header className="site-header">
        <a className="brand" href="#">rumbo<span>.</span></a>
        <nav className="desktop-nav" aria-label="Navegación principal">
          <a href="#ofertas">Paquetes</a>
          <a href="/reservas">Mis reservas</a>
        </nav>
        <div className="header-actions" aria-label="Acceso a la cuenta" />
      </header>
      <div className="hero-content">
        <div className="hero-copy">
          <p className="eyebrow">Viaja desde Perú</p>
          <h1>Tú decides el rumbo.</h1>
          <p>Explora nuestros paquetes por destino o duración.</p>
        </div>
        <form className={styles.search} id="buscador" role="search" onSubmit={event => {
          event.preventDefault();
          document.getElementById("ofertas")?.scrollIntoView({ behavior: "smooth" });
        }}>
          <Search aria-hidden="true" size={21} />
          <input type="search" aria-label="Buscar paquetes" placeholder="Destino o duración" value={query} onChange={e => setQuery(e.target.value)} />
          <button type="submit">Buscar</button>
        </form>
      </div>
    </section>
    <section className="offers-section" id="ofertas">
      <div className="section-heading"><div>
        <p className="section-kicker">Catálogo de viajes</p>
        <h2>Escapadas que marcan el rumbo</h2>
        <p>{catalog.message}</p>
      </div></div>
      <div className={styles.filters} aria-label="Destinos">
        {["", ...cities].map(city => <button key={city} type="button" aria-pressed={query === city}
          onClick={() => setQuery(city)}>{city || "Todos"}</button>)}
      </div>
      <p key={results.length} className={styles.count} role="status">{!catalog.packages.length ? "No hay paquetes publicados en este momento." : results.length === 0 ? "No encontramos coincidencias. Prueba con otro destino o elige Todos." :
        results.length === 1 ? "1 paquete" : results.length + " paquetes"}</p>
      <div className={`deal-grid ${styles.grid}`}>
        {results.map(p => <article className="deal-card" key={p.id}>
          <div className="deal-image">
            <PackageImageCarousel fallbackSrc={p.image} alt={p.destination} fill shade />
            <span className="deal-tag">{p.tag}</span>
          </div>
          <div className="deal-content">
            <div className={styles.place}><MapPin size={15} />{p.city}, {p.country}</div>
            <h3>{p.destination}</h3>
            <p className="deal-duration"><Clock3 />{p.duration}</p>
            {p.summary && <p className={styles.description}>{p.summary}</p>}
            {p.included.length > 0 && <ul>{p.included.map(item => <li key={item}>{item}</li>)}</ul>}
          </div>
        </article>)}
      </div>
    </section>
    <footer className="site-footer">
      <a className="brand footer-brand" href="#">rumbo<span>.</span></a>
      <nav><a href="/reservas">Consultar reserva</a><a href="/panel">Portal Partner</a><a href="/agencia">Portal Agencia</a></nav>
      <small>© 2026 Rumbo.</small>
    </footer>
  </main>;
}
