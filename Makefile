SHELL := /bin/bash

install:
	npm i

dev:
	npm run dev

start:
	npm run start

demo:
	npm run demo

eval:
	npm run eval

seed-demo:
	npm run seed-demo

fmt:
	npx prettier -w . || true

typecheck:
	npm run typecheck
