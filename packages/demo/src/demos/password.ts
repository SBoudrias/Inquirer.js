import { password } from '@inquirer/prompts';

const demo = async (): Promise<void> => {
  console.log(
    'Answer:',
    await password({
      message: 'Enter a silent password?',
    }),
  );

  console.log(
    'Answer:',
    await password({
      message: 'Enter a masked password?',
      mask: '*',
    }),
  );
};

if (import.meta.url.startsWith('file:')) {
  if (process.argv[1] === import.meta.filename) {
    await demo();
  }
}

export default demo;
