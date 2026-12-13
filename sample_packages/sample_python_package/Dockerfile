FROM python:3.14.11@sha256:38299adf50ec9b8cc70f7578c1f18c17d151c41a527915db0a4f338a16cad465

WORKDIR /sample_python_package

COPY . /sample_python_package

RUN pip install --upgrade build

RUN python3 -m build
