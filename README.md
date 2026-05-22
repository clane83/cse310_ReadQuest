# ReadQuest

## Description

ReadQuest is a Node.js reading comprehension web app for grade school students and parents. Parents can create accounts, add child logins, set reading goals, review progress, and manage rewards. Students can read passages, take quizzes, save book reports, request rewards, and track their reading progress.

This project was built for CSE 310 Module 2 as a dynamic web app using JavaScript and Node.js.

## Framework / Technology

- Node.js JavaScript server
- Server-side dynamic routing in `server.js`
- HTML, CSS, and browser JavaScript for the user interface
- JSON file storage used as the app database

## Dynamic Web App Requirements

ReadQuest demonstrates server-generated and data-driven web content:

- The app runs locally with the Node test server using `npm start`.
- User input changes displayed content through logins, forms, topic choices, reading levels, quizzes, book reports, and reward requests.
- The server reads and writes app data through the JSON data store.
- The app includes dynamic API responses used by the main pages.
- The app also includes server-rendered Node pages under `/dynamic`.

Dynamic server-rendered pages:

- `/dynamic/library` - filters stored reading passages by topic and reading level.
- `/dynamic/progress` - calculates and displays student progress from stored data.
- `/dynamic/quizzes` - displays quiz history for a selected student.

The third dynamic page, `/dynamic/quizzes`, satisfies the additional requirement for an extra dynamically generated page. The JSON data store also satisfies the database integration option.

## How to Run

1. Install Node.js version 18 or newer.
2. Open this project folder in a terminal.
3. Start the local server:

```bash
npm start
```

4. Open the app in a browser:

```text
http://127.0.0.1:3000
```

5. Open the dynamic Node pages:

```text
http://127.0.0.1:3000/dynamic/library
http://127.0.0.1:3000/dynamic/progress
http://127.0.0.1:3000/dynamic/quizzes
```

## Test Logins

Parent login:

```text
Email: email@testing.com
Password: Testing1234!
```

Child login:

```text
Username: awesomekid
Password: testingkid1
```

## Useful Files

- `server.js` - Node server, API routes, dynamic HTML routes, and app logic.
- `public/` - HTML, CSS, and browser JavaScript files.
- `server/db/jsonStore.js` - JSON data storage helper.
- `data/` - local data files used by the app.

## Development Notes

The app can optionally use an OpenAI API key for generated passages and grading. If no API key is configured, ReadQuest uses local fallback content so the project still runs for grading and testing.
