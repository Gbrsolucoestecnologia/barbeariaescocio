import { useOutletContext } from 'react-router-dom';
import About from '../components/About';
import BookingWidget from '../components/BookingWidget';
import Gallery from '../components/Gallery';
import Hero from '../components/Hero';
import { Contact, Location } from '../components/Location';
import { Container, SectionHeading } from '../components/Section';
import Services from '../components/Services';
import StoreTeaser from '../components/StoreTeaser';
import { Reveal } from '../../lib/motion';
import { useSiteData } from '../../lib/site';

export default function Home() {
  const { introDone } = useOutletContext<{ introDone: boolean }>();
  const { content } = useSiteData();
  return (
    <>
      <Hero start={introDone} />
      <About />
      <Services />
      <section id="agendamento" className="relative py-24 sm:py-36">
        <Container>
          <SectionHeading eyebrow={content.sections.bookingEyebrow} title={content.sections.bookingTitle} subtitle={content.sections.bookingSubtitle} />
          <Reveal kind="up">
            <BookingWidget />
          </Reveal>
        </Container>
      </section>
      <Gallery />
      <StoreTeaser store="barber" />
      <StoreTeaser store="shop" />
      <Location />
      <Contact />
    </>
  );
}
