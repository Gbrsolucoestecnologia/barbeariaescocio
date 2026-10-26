import { useSearchParams } from 'react-router-dom';
import BookingWidget from '../components/BookingWidget';
import { Container, SectionHeading } from '../components/Section';
import { useSiteData } from '../../lib/site';

export default function BookingPage() {
  const [params] = useSearchParams();
  const { content } = useSiteData();
  const id = Number(params.get('servico')) || undefined;
  return (
    <section className="min-h-screen pb-24 pt-32 sm:pt-40">
      <Container className="max-w-5xl">
        <SectionHeading eyebrow={content.sections.bookingEyebrow} title={content.sections.bookingTitle} subtitle={content.sections.bookingSubtitle} />
        <BookingWidget initialServiceId={id} />
      </Container>
    </section>
  );
}
