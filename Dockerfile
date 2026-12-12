FROM ubuntu:24.04
ENV DEBIAN_FRONTEND=noninteractive OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git openssh-client python3 python3-numpy python3-cryptography python3-scipy tini && \
 cd /tmp && url=https://dl.openfoam.com/repos/deb/dists/noble/main/pool/2512_0 && \
 curl -fLsS --retry 4 "$url/binary-all/openfoam2512-common_2512.0-2_all.deb" -o common.deb && \
 curl -fLsS --retry 4 "$url/binary-amd64/openfoam2512_2512.0-2_amd64.deb" -o foam.deb && \
 echo 'f438ecbfaff0248b9273502f3b43a6cb1b4f81c07224dbda811f1b48d989026f  common.deb' | sha256sum -c - && \
 echo 'c59e65ffd99c9143fd7c2594dc9776e9d7190124965efdb667e28677d93f3fed  foam.deb' | sha256sum -c - && \
 apt-get install -y --no-install-recommends ./common.deb ./foam.deb && rm common.deb foam.deb && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --uid 13001 solver && test -f /usr/lib/openfoam/openfoam2512/etc/bashrc
USER solver
WORKDIR /home/solver
COPY fetch.py .
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["python3","-u","fetch.py"]

