# LearnHub — Learning management system

Instructors publish courses with lessons and quizzes; students track progress and earn printable certificates.

**Live demo:** https://keli-learnhub.onrender.com *(free hosting: the first visit after a quiet spell can take up to a minute to wake up, and demo data resets then)*

![LearnHub screenshot](docs/screenshot.webp)

## Features
- Course catalogue with free and paid courses (Paystack)
- Lesson player with YouTube/Vimeo/MP4 video and progress tracking
- Graded quizzes; certificate once all lessons are done and the quiz is passed
- Instructor studio: lessons, reordering, quiz builder, student progress

## Demo accounts
Password for all: `password` (there are one-click buttons on the login page)

| Role | Email |
|------|-------|
| Student | student@learnhub.test |
| Instructor | instructor@learnhub.test |

## Tech
- **Back end:** Node.js 22 with zero npm dependencies: a custom HTTP router, built-in `node:sqlite` database, scrypt password hashing, HMAC-signed tokens, role and ownership checks on every route
- **Front end:** vanilla JavaScript single-page app with hash routing and escaped HTML templates
- **Payments:** Paystack, initialised and verified server-side, with webhook signature checks and amount verification

## Run locally
```bash
node server.js          # http://localhost:3006
```
Requires Node.js 22.5+. The database (`data/app.db`) is created and filled with demo data on first start.

### Paystack
Copy `.env.example` to `.env` and add your `PAYSTACK_SECRET_KEY` / `PAYSTACK_PUBLIC_KEY` (test keys start with `sk_test_` / `pk_test_`). Never commit `.env`.

## Credits
Original code by [Ernest Kekeli Wemegah](https://keli-1.github.io), inspired by the features of learning-management projects. Photos from [Unsplash](https://unsplash.com).
