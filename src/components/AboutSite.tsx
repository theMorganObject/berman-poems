import Link from 'next/link';

function AboutSite() {
  return (
    <div className='max-w-md'>
      <h2 className='font-tangerine text-center text-4xl mb-6'>Site Info</h2>
      <p className='mb-4'>
        Lorem ipsum dolor sit amet consectetur adipisicing elit. Necessitatibus
        beatae autem vitae ducimus hic cum quas atque totam amet iure eligendi
        accusamus maxime, fugit inventore voluptatibus incidunt ipsa ex aliquid!
      </p>
      <p className='mb-4'>
        Lorem ipsum dolor sit amet consectetur adipisicing elit. Similique
        explicabo odio aliquid nemo facilis, maiores totam fuga neque tempore
        illo atque, laboriosam architecto perferendis eaque natus id deleniti
        quos at!
      </p>
      <p className='mb-4'>
        Lorem ipsum, dolor sit amet consectetur adipisicing elit. Quod
        architecto nostrum deleniti nemo laboriosam repellendus! Obcaecati nam
        non, aut aspernatur inventore, officia esse sed quos possimus sapiente
        deleniti, tenetur adipisci.
      </p>
      <Link href='/admin' className='underline text-sm'>Author sign-in</Link>
    </div>
  );
}

export default AboutSite;
