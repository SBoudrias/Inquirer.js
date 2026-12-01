import { number } from '@inquirer/prompts';

const demo = async () => {
  console.log(
    'Answer:',
    await number({
      message: 'Enter your age?',
    }),
  );

  console.log(
    'Answer:',
    await number({
      message: 'Enter an integer or a decimal number?',
      step: 'any',
    }),
  );

  console.log(
    'Answer:',
    await number({
      message: 'Enter a number between 5 and 8?',
      min: 5,
      max: 8,
    }),
  );
};

if (import.meta.url.startsWith('file:')) {
  const modulePath = import.meta.filename;
  if (process.argv[1] === modulePath) {
    await demo();
  }
}

export default demo;
