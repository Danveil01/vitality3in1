import { getContent } from "@/lib/services/content";
import { SplitBanner } from "@/components/Sections";
import { ContactForm } from "@/components/Forms";
import { GlobeIcon, MailIcon, PhoneIcon, PinIcon } from "@/components/Icons";
import { telHref } from "@/lib/format";

export const metadata = { title: "Contact Us" };

export default async function ContactPage() {
  const { contact, site } = await getContent();
  return (
    <>
      <SplitBanner banner={contact.banner} />
      <section className="section">
        <div className="container contact-grid">
          <div>
            <h2 className="h3">{contact.formTitle}</h2>
            <p className="muted">{contact.formText}</p>
            <ContactForm />

            <p className="divider-label">
              <span>Or contact us directly</span>
            </p>
            <div className="contact-cards">
              <div className="contact-card">
                <PhoneIcon size={34} />
                <div>
                  <strong>Phone</strong>
                  {site.phones.map((p) => (
                    <a key={p} href={telHref(p)}>{p}</a>
                  ))}
                </div>
              </div>
              <div className="contact-card">
                <MailIcon size={34} className="mail-dark" />
                <div>
                  <strong>Email</strong>
                  {site.emails.map((e) => (
                    <a key={e} href={`mailto:${e}`}>
                      {e.split("@")[0]}@<wbr />
                      {e.split("@")[1]}
                    </a>
                  ))}
                </div>
              </div>
              <div className="contact-card">
                <PinIcon size={34} />
                <div>
                  <strong>Address</strong>
                  <span>{site.location}</span>
                </div>
              </div>
              {contact.website && (
                <div className="contact-card">
                  <GlobeIcon size={34} />
                  <div>
                    <strong>Website</strong>
                    <a href={contact.website.startsWith("http") ? contact.website : `https://${contact.website}`}>
                      {contact.website}
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div>
            <h2 className="h3">Find Us</h2>
            <div className="map">
              <iframe
                title={`Map of ${contact.mapQuery}`}
                src={`https://maps.google.com/maps?q=${encodeURIComponent(contact.mapQuery)}&z=14&output=embed`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
            {contact.mapLink && (
              <a className="btn btn--primary btn--sm map-directions" href={contact.mapLink} target="_blank" rel="noreferrer">
                Get directions on Google Maps
              </a>
            )}
            <div className="hours-card">
              <h3>Business Hours</h3>
              <dl>
                {contact.hours.map((h) => (
                  <div key={h.day}>
                    <dt>{h.day}</dt>
                    <dd>{h.time}</dd>
                  </div>
                ))}
              </dl>
              <p>{contact.hoursNote}</p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
