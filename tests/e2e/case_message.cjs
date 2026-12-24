/* A case message as the owner writes it, and a small poster, for the Case setup tests. */
const people = (left) => Math.ceil(left / 2000);
const story = (name, left, more = '') =>
  `*A Pipe in his head and water in his brain. ${name}'s only hope is you.* 💔

_His brain cannot let the water out. Now his head is *7.6 cm bigger.*_
${more}
His father is an imam. He cannot pay for the treatment.

🔴 *Rs. ${left.toLocaleString('en-US')} STILL LEFT*

• _*Only ${people(left)} people giving Rs. 2,000 is enough to save ${name}.*_ 🤲

03097458815 👈 Click to Copy
EASYPAISA / JAZZCASH – Wajdan Khan (GiveLife Foundation account)

Reply *Done* after donating.`;
/* as long as the owner's longest ones: three lines more on a phone */
const LONG = `
⚠️ _*From birth he has a hole in his spine (Spina Bifida). Doctors put a thin pipe in his head to help him. If that pipe gets blocked, his life is at stake.*_
`;
/* a small dark poster (120 x 150 JPEG) */
const JPG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhb' +
    'WGkJ6jq62rZ4C8ybqmx5moq6T/wAALCACWAHgBAREA/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAA' +
    'AAAAAAAA/9oACAEBAAA/AJwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
    'AAAAAAAAAAAAAAAAAAAAAAAP/Z',
  'base64',
);
module.exports = { story, people, LONG, JPG };
